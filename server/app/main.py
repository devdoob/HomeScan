"""HomeScan upload server (laptop prototype).

Implements the "Upload API" contract from the repo README: scan-job registration and chunked,
resumable file uploads. Storage is plain disk plus SQLite, both under the data directory.

Run from the `server/` folder:
    uvicorn app.main:app --host 0.0.0.0 --port 8000
"""

from __future__ import annotations

import hashlib
import html
import json
import os
import re
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.responses import FileResponse, HTMLResponse, JSONResponse
from starlette.routing import Route

MAX_CHUNK_SIZE = 64 * 1024 * 1024
STATIC_DIR = Path(__file__).resolve().parent / "static"
_SAFE_PART = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")

SCHEMA = """
CREATE TABLE IF NOT EXISTS jobs (
    id            TEXT PRIMARY KEY,
    client_job_id TEXT NOT NULL UNIQUE,
    title         TEXT NOT NULL,
    address       TEXT NOT NULL,
    agent_name    TEXT NOT NULL,
    status        TEXT NOT NULL,          -- uploading | submitted
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    submitted_at  TEXT
);
CREATE TABLE IF NOT EXISTS rooms (
    job_id        TEXT NOT NULL REFERENCES jobs(id),
    room_id       TEXT NOT NULL,
    name          TEXT NOT NULL,
    source        TEXT NOT NULL,
    quality_score INTEGER,
    PRIMARY KEY (job_id, room_id)
);
CREATE TABLE IF NOT EXISTS uploads (
    id            TEXT PRIMARY KEY,
    job_id        TEXT NOT NULL REFERENCES jobs(id),
    relative_path TEXT NOT NULL,
    size_bytes    INTEGER NOT NULL,
    chunk_size    INTEGER NOT NULL,
    status        TEXT NOT NULL,          -- pending | complete
    created_at    TEXT NOT NULL,
    completed_at  TEXT,
    UNIQUE (job_id, relative_path)
);
CREATE TABLE IF NOT EXISTS chunks (
    upload_id TEXT NOT NULL REFERENCES uploads(id),
    idx       INTEGER NOT NULL,
    PRIMARY KEY (upload_id, idx)
);
"""


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _total_chunks(size_bytes: int, chunk_size: int) -> int:
    return (size_bytes + chunk_size - 1) // chunk_size


def _clean_relative_path(raw: str) -> str:
    """Returns the path with forward slashes, or raises 400 if it could escape the job folder."""
    parts = raw.replace("\\", "/").split("/")
    if not parts or len(parts) > 4 or not all(_SAFE_PART.match(p) for p in parts):
        raise HTTPException(400, f"Invalid relative_path: {raw!r}")
    return "/".join(parts)


async def _json_object(request: Request) -> dict:
    try:
        body = await request.json()
    except (ValueError, UnicodeDecodeError):
        raise HTTPException(400, "Request body is not valid JSON")
    if not isinstance(body, dict):
        raise HTTPException(400, "Request body must be a JSON object")
    return body


def _text(body: dict, key: str, *, required: bool = False) -> str:
    value = body.get(key)
    if value is None and not required:
        return ""
    if not isinstance(value, str) or (required and not value):
        raise HTTPException(400, f"'{key}' must be a{' non-empty' if required else ''} string")
    return value


def _integer(body: dict, key: str, *, minimum: int, maximum: int | None = None) -> int:
    value = body.get(key)
    if isinstance(value, bool) or not isinstance(value, int):
        raise HTTPException(400, f"'{key}' must be an integer")
    if value < minimum or (maximum is not None and value > maximum):
        raise HTTPException(400, f"'{key}' is out of range")
    return value


def create_app(data_dir: str | os.PathLike | None = None) -> Starlette:
    root = Path(data_dir or os.environ.get("HOMESCAN_DATA_DIR") or Path(__file__).resolve().parent.parent / "data")
    jobs_root = root / "jobs"
    jobs_root.mkdir(parents=True, exist_ok=True)
    db_path = root / "homescan.db"

    @contextmanager
    def db() -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(db_path, timeout=30)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        try:
            with conn:  # one transaction per request
                yield conn
        finally:
            conn.close()

    with db() as conn:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript(SCHEMA)

    def job_dir(job_id: str) -> Path:
        return jobs_root / job_id

    def file_path(upload: sqlite3.Row) -> Path:
        return job_dir(upload["job_id"]) / upload["relative_path"]

    def part_path(upload: sqlite3.Row) -> Path:
        final = file_path(upload)
        return final.with_name(final.name + ".part")

    def next_chunk(conn: sqlite3.Connection, upload: sqlite3.Row) -> int:
        """Index of the first chunk not stored yet (the app sends chunks in order from here)."""
        total = _total_chunks(upload["size_bytes"], upload["chunk_size"])
        if upload["status"] == "complete":
            return total
        have = {r["idx"] for r in conn.execute("SELECT idx FROM chunks WHERE upload_id = ?", (upload["id"],))}
        index = 0
        while index < total and index in have:
            index += 1
        return index

    def get_job(conn: sqlite3.Connection, job_id: str) -> sqlite3.Row:
        job = conn.execute("SELECT * FROM jobs WHERE id = ?", (job_id,)).fetchone()
        if job is None:
            raise HTTPException(404, "Unknown job_id")
        return job

    def get_upload(conn: sqlite3.Connection, upload_id: str) -> sqlite3.Row:
        upload = conn.execute("SELECT * FROM uploads WHERE id = ?", (upload_id,)).fetchone()
        if upload is None:
            raise HTTPException(404, "Unknown upload_id")
        return upload

    def job_summary(conn: sqlite3.Connection, job: sqlite3.Row) -> dict:
        rooms = [dict(r) for r in conn.execute(
            "SELECT room_id, name, source, quality_score FROM rooms WHERE job_id = ? ORDER BY rowid", (job["id"],))]
        files = []
        for u in conn.execute("SELECT * FROM uploads WHERE job_id = ? ORDER BY relative_path", (job["id"],)):
            files.append({
                "relative_path": u["relative_path"],
                "size_bytes": u["size_bytes"],
                "status": u["status"],
                "chunks_received": next_chunk(conn, u),
                "chunks_total": _total_chunks(u["size_bytes"], u["chunk_size"]),
            })
        return {**dict(job), "job_id": job["id"], "rooms": rooms, "files": files}

    async def health(request: Request) -> JSONResponse:
        return JSONResponse({"status": "ok"})

    def save_job(body: dict, header_agent: str) -> dict:
        client_job_id = _text(body, "client_job_id", required=True)
        title, address = _text(body, "title"), _text(body, "address")
        agent = _text(body, "agent_name") or header_agent
        rooms = body.get("rooms") or []
        if not isinstance(rooms, list) or not all(isinstance(r, dict) for r in rooms):
            raise HTTPException(400, "'rooms' must be a list of objects")
        room_rows = []
        for r in rooms:
            score = r.get("quality_score")
            if score is not None and (isinstance(score, bool) or not isinstance(score, int)):
                raise HTTPException(400, "'quality_score' must be an integer or null")
            room_rows.append((_text(r, "room_id", required=True), _text(r, "name"), _text(r, "source"), score))
        now = _now()
        with db() as conn:
            row = conn.execute("SELECT id FROM jobs WHERE client_job_id = ?", (client_job_id,)).fetchone()
            if row is None:
                job_id = uuid.uuid4().hex
                conn.execute(
                    "INSERT INTO jobs (id, client_job_id, title, address, agent_name, status, created_at, updated_at)"
                    " VALUES (?, ?, ?, ?, ?, 'uploading', ?, ?)",
                    (job_id, client_job_id, title, address, agent, now, now),
                )
            else:
                job_id = row["id"]
                conn.execute(
                    "UPDATE jobs SET title = ?, address = ?, agent_name = ?, updated_at = ? WHERE id = ?",
                    (title, address, agent, now, job_id),
                )
                conn.execute("DELETE FROM rooms WHERE job_id = ?", (job_id,))
            conn.executemany(
                "INSERT OR REPLACE INTO rooms (job_id, room_id, name, source, quality_score) VALUES (?, ?, ?, ?, ?)",
                [(job_id, *r) for r in room_rows],
            )
        job_dir(job_id).mkdir(parents=True, exist_ok=True)
        return {"job_id": job_id}

    async def register_job(request: Request) -> JSONResponse:
        body = await _json_object(request)
        return JSONResponse(await run_in_threadpool(save_job, body, request.headers.get("x-agent-name", "")))

    def list_jobs(request: Request) -> JSONResponse:
        with db() as conn:
            jobs = conn.execute("SELECT * FROM jobs ORDER BY created_at DESC").fetchall()
            return JSONResponse({"jobs": [job_summary(conn, j) for j in jobs]})

    def job_detail(request: Request) -> JSONResponse:
        with db() as conn:
            return JSONResponse(job_summary(conn, get_job(conn, request.path_params["job_id"])))

    def start_file(job_id: str, body: dict) -> dict:
        rel = _clean_relative_path(_text(body, "relative_path"))
        size_bytes = _integer(body, "size_bytes", minimum=0)
        chunk_size = _integer(body, "chunk_size", minimum=1, maximum=MAX_CHUNK_SIZE)
        with db() as conn:
            get_job(conn, job_id)
            upload = conn.execute(
                "SELECT * FROM uploads WHERE job_id = ? AND relative_path = ?", (job_id, rel)).fetchone()
            if upload is not None and (upload["size_bytes"] != size_bytes or upload["chunk_size"] != chunk_size):
                # The file changed on the phone (room rescanned): throw away what we had.
                conn.execute("DELETE FROM chunks WHERE upload_id = ?", (upload["id"],))
                conn.execute("DELETE FROM uploads WHERE id = ?", (upload["id"],))
                part_path(upload).unlink(missing_ok=True)
                file_path(upload).unlink(missing_ok=True)
                upload = None
            if upload is None:
                upload_id = uuid.uuid4().hex
                now = _now()
                conn.execute(
                    "INSERT INTO uploads (id, job_id, relative_path, size_bytes, chunk_size, status, created_at)"
                    " VALUES (?, ?, ?, ?, ?, 'pending', ?)",
                    (upload_id, job_id, rel, size_bytes, chunk_size, now),
                )
                conn.execute("UPDATE jobs SET status = 'uploading', updated_at = ? WHERE id = ?", (now, job_id))
                return {"upload_id": upload_id, "next_chunk": 0}
            return {"upload_id": upload["id"], "next_chunk": next_chunk(conn, upload)}

    async def init_file(request: Request) -> JSONResponse:
        body = await _json_object(request)
        return JSONResponse(await run_in_threadpool(start_file, request.path_params["job_id"], body))

    def store_chunk(upload_id: str, index: int, data: bytes) -> dict:
        with db() as conn:
            upload = get_upload(conn, upload_id)
            total = _total_chunks(upload["size_bytes"], upload["chunk_size"])
            if index >= total:
                raise HTTPException(400, f"Chunk index {index} out of range (file has {total} chunks)")
            if upload["status"] == "complete":
                return {"next_chunk": total}  # replay after a lost response; nothing to do
            offset = index * upload["chunk_size"]
            expected = min(upload["chunk_size"], upload["size_bytes"] - offset)
            if len(data) != expected:
                raise HTTPException(400, f"Chunk {index} is {len(data)} bytes, expected {expected}")
            part = part_path(upload)
            part.parent.mkdir(parents=True, exist_ok=True)
            with open(part, "r+b" if part.exists() else "w+b") as f:
                f.seek(offset)
                f.write(data)
                f.flush()
                os.fsync(f.fileno())
            conn.execute("INSERT OR IGNORE INTO chunks (upload_id, idx) VALUES (?, ?)", (upload_id, index))
            return {"next_chunk": next_chunk(conn, upload)}

    async def put_chunk(request: Request) -> JSONResponse:
        expected_sha = request.headers.get("x-chunk-sha256", "").strip().lower()
        if not expected_sha:
            raise HTTPException(400, "Missing X-Chunk-Sha256 header")
        digest = hashlib.sha256()
        buffer = bytearray()
        async for piece in request.stream():
            buffer.extend(piece)
            if len(buffer) > MAX_CHUNK_SIZE:
                raise HTTPException(413, "Chunk too large")
            digest.update(piece)
        if digest.hexdigest() != expected_sha:
            raise HTTPException(400, "Chunk SHA-256 does not match X-Chunk-Sha256")
        params = request.path_params
        return JSONResponse(await run_in_threadpool(store_chunk, params["upload_id"], params["index"], bytes(buffer)))

    def complete_file(request: Request) -> JSONResponse:
        upload_id = request.path_params["upload_id"]
        with db() as conn:
            upload = get_upload(conn, upload_id)
            if upload["status"] != "complete":
                total = _total_chunks(upload["size_bytes"], upload["chunk_size"])
                have = next_chunk(conn, upload)
                if have < total:
                    raise HTTPException(409, f"Upload incomplete: chunk {have} of {total} is missing")
                part, final = part_path(upload), file_path(upload)
                final.parent.mkdir(parents=True, exist_ok=True)
                if total == 0:
                    part.touch()
                if part.stat().st_size != upload["size_bytes"]:
                    raise HTTPException(500, "Stored file size does not match size_bytes")
                os.replace(part, final)
                conn.execute(
                    "UPDATE uploads SET status = 'complete', completed_at = ? WHERE id = ?", (_now(), upload_id))
                conn.execute("DELETE FROM chunks WHERE upload_id = ?", (upload_id,))
        return JSONResponse({"status": "complete"})

    def submit_job(request: Request) -> JSONResponse:
        job_id = request.path_params["job_id"]
        with db() as conn:
            get_job(conn, job_id)
            pending = [r["relative_path"] for r in conn.execute(
                "SELECT relative_path FROM uploads WHERE job_id = ? AND status != 'complete'", (job_id,))]
            if pending:
                raise HTTPException(409, f"Files not fully uploaded: {', '.join(pending)}")
            now = _now()
            conn.execute(
                "UPDATE jobs SET status = 'submitted', submitted_at = ?, updated_at = ? WHERE id = ?",
                (now, now, job_id),
            )
            summary = job_summary(conn, get_job(conn, job_id))
        # Manifest next to the files, so the processing pipeline needs no database access.
        manifest = job_dir(job_id) / "job.json"
        manifest.parent.mkdir(parents=True, exist_ok=True)
        manifest.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
        return JSONResponse({"job_id": job_id, "status": "submitted"})

    def download_file(request: Request) -> FileResponse:
        """Serves a fully uploaded file of a job (used by the web viewer)."""
        rel = _clean_relative_path(request.path_params["path"])
        with db() as conn:
            upload = conn.execute(
                "SELECT * FROM uploads WHERE job_id = ? AND relative_path = ? AND status = 'complete'",
                (request.path_params["job_id"], rel)).fetchone()
        if upload is None:
            raise HTTPException(404, "No such file")
        return FileResponse(file_path(upload))

    def view_job(request: Request) -> FileResponse:
        with db() as conn:
            get_job(conn, request.path_params["job_id"])
        return FileResponse(STATIC_DIR / "viewer.html", media_type="text/html")

    def index(request: Request) -> HTMLResponse:
        with db() as conn:
            jobs = conn.execute("SELECT * FROM jobs ORDER BY created_at DESC").fetchall()
        items = "".join(
            f'<li><a href="/view/{j["id"]}">{html.escape(j["title"] or "Untitled scan")}</a>'
            f' ({html.escape(j["status"])}, {html.escape(j["created_at"])})</li>' for j in jobs)
        return HTMLResponse(
            "<!DOCTYPE html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
            "<title>HomeScan server</title><body style='font:16px system-ui;margin:2rem'>"
            f"<h1>HomeScan scans</h1><ul>{items or '<li>No scans uploaded yet.</li>'}</ul>")

    async def http_error(request: Request, exc: HTTPException) -> JSONResponse:
        return JSONResponse({"detail": exc.detail}, status_code=exc.status_code)

    return Starlette(
        routes=[
            Route("/", index),
            Route("/health", health),
            Route("/view/{job_id}", view_job),
            Route("/v1/scan-jobs/{job_id}/files/{path:path}", download_file, methods=["GET"]),
            Route("/v1/scan-jobs", register_job, methods=["POST"]),
            Route("/v1/scan-jobs", list_jobs, methods=["GET"]),
            Route("/v1/scan-jobs/{job_id}", job_detail, methods=["GET"]),
            Route("/v1/scan-jobs/{job_id}/files", init_file, methods=["POST"]),
            Route("/v1/uploads/{upload_id}/chunks/{index:int}", put_chunk, methods=["PUT"]),
            Route("/v1/uploads/{upload_id}/complete", complete_file, methods=["POST"]),
            Route("/v1/scan-jobs/{job_id}/submit", submit_job, methods=["POST"]),
        ],
        exception_handlers={HTTPException: http_error},
    )


app = create_app()
