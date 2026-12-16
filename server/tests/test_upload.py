"""End-to-end tests of the upload contract, driving the API the same way the Android app does."""

import hashlib
import json
import os

import pytest
from starlette.testclient import TestClient

from app.main import create_app

CHUNK = 1024  # small chunks keep the tests fast; the app uses 8 MB


@pytest.fixture()
def data_dir(tmp_path):
    return tmp_path


@pytest.fixture()
def client(data_dir):
    return TestClient(create_app(data_dir), headers={"X-Agent-Name": "tester"})


def register(client, client_job_id="job-1", rooms=None):
    body = {
        "client_job_id": client_job_id,
        "title": "House 12",
        "address": "F-10, Islamabad",
        "agent_name": "tester",
        "rooms": rooms or [{"room_id": "room-a", "name": "Bedroom", "source": "live_arcore", "quality_score": 97}],
    }
    r = client.post("/v1/scan-jobs", json=body)
    assert r.status_code == 200, r.text
    return r.json()["job_id"]


def init(client, job_id, path, size, chunk=CHUNK):
    r = client.post(f"/v1/scan-jobs/{job_id}/files",
                    json={"relative_path": path, "size_bytes": size, "chunk_size": chunk})
    assert r.status_code == 200, r.text
    return r.json()


def put(client, upload_id, index, data, sha=None):
    return client.put(f"/v1/uploads/{upload_id}/chunks/{index}", content=data,
                      headers={"X-Chunk-Sha256": sha or hashlib.sha256(data).hexdigest()})


def chunks_of(data, chunk=CHUNK):
    return [data[i:i + chunk] for i in range(0, len(data), chunk)]


def test_full_upload_and_submit(client, data_dir):
    job_id = register(client)
    payload = os.urandom(CHUNK * 3 + 100)
    up = init(client, job_id, "room-a/capture.mp4", len(payload))
    assert up["next_chunk"] == 0
    for i, c in enumerate(chunks_of(payload)):
        assert put(client, up["upload_id"], i, c).status_code == 200
    assert client.post(f"/v1/uploads/{up['upload_id']}/complete", json={}).status_code == 200

    stored = data_dir / "jobs" / job_id / "room-a" / "capture.mp4"
    assert stored.read_bytes() == payload
    assert not stored.with_name("capture.mp4.part").exists()

    r = client.post(f"/v1/scan-jobs/{job_id}/submit", json={})
    assert r.status_code == 200 and r.json()["status"] == "submitted"
    manifest = json.loads((data_dir / "jobs" / job_id / "job.json").read_text(encoding="utf-8"))
    assert manifest["status"] == "submitted"
    assert manifest["rooms"][0]["quality_score"] == 97
    assert manifest["files"][0]["status"] == "complete"


def test_register_is_upsert_on_client_job_id(client):
    first = register(client)
    second = register(client, rooms=[
        {"room_id": "room-a", "name": "Bedroom", "source": "live_arcore", "quality_score": 80},
        {"room_id": "room-b", "name": "Kitchen", "source": "imported_video", "quality_score": None},
    ])
    assert first == second
    detail = client.get(f"/v1/scan-jobs/{first}").json()
    assert [r["room_id"] for r in detail["rooms"]] == ["room-a", "room-b"]
    assert register(client, client_job_id="job-2") != first


def test_resume_reports_chunks_already_stored(client, data_dir):
    job_id = register(client)
    payload = os.urandom(CHUNK * 4)
    parts = chunks_of(payload)
    up = init(client, job_id, "room-a/capture.mp4", len(payload))
    put(client, up["upload_id"], 0, parts[0])
    put(client, up["upload_id"], 1, parts[1])

    # App reinstalled: it lost its upload_id and asks again.
    again = init(client, job_id, "room-a/capture.mp4", len(payload))
    assert again == {"upload_id": up["upload_id"], "next_chunk": 2}

    # Survives a server restart too.
    restarted = TestClient(create_app(data_dir))
    assert init(restarted, job_id, "room-a/capture.mp4", len(payload))["next_chunk"] == 2
    for i in (2, 3):
        assert put(restarted, up["upload_id"], i, parts[i]).status_code == 200
    assert restarted.post(f"/v1/uploads/{up['upload_id']}/complete", json={}).status_code == 200
    assert (data_dir / "jobs" / job_id / "room-a" / "capture.mp4").read_bytes() == payload

    # A finished file reports every chunk as present, and complete stays idempotent.
    assert init(restarted, job_id, "room-a/capture.mp4", len(payload))["next_chunk"] == 4
    assert restarted.post(f"/v1/uploads/{up['upload_id']}/complete", json={}).status_code == 200


def test_resent_chunk_is_accepted(client):
    job_id = register(client)
    payload = os.urandom(CHUNK * 2)
    parts = chunks_of(payload)
    up = init(client, job_id, "room-a/poses.jsonl", len(payload))
    assert put(client, up["upload_id"], 0, parts[0]).status_code == 200
    assert put(client, up["upload_id"], 0, parts[0]).status_code == 200  # response was lost, app retries
    assert put(client, up["upload_id"], 1, parts[1]).status_code == 200
    assert client.post(f"/v1/uploads/{up['upload_id']}/complete", json={}).status_code == 200


def test_bad_checksum_and_bad_sizes_are_rejected(client):
    job_id = register(client)
    payload = os.urandom(CHUNK + 10)
    up = init(client, job_id, "room-a/capture.mp4", len(payload))
    uid = up["upload_id"]
    assert put(client, uid, 0, payload[:CHUNK], sha="0" * 64).status_code == 400
    assert put(client, uid, 0, payload[:CHUNK - 1]).status_code == 400   # short non-final chunk
    assert put(client, uid, 1, payload[CHUNK:] + b"x").status_code == 400  # long final chunk
    assert put(client, uid, 2, b"x").status_code == 400                   # index past the end
    assert client.put(f"/v1/uploads/{uid}/chunks/0", content=b"x").status_code == 400  # no header
    assert init(client, job_id, "room-a/capture.mp4", len(payload))["next_chunk"] == 0


def test_complete_and_submit_refuse_missing_chunks(client):
    job_id = register(client)
    payload = os.urandom(CHUNK * 2)
    up = init(client, job_id, "room-a/capture.mp4", len(payload))
    put(client, up["upload_id"], 0, payload[:CHUNK])
    assert client.post(f"/v1/uploads/{up['upload_id']}/complete", json={}).status_code == 409
    assert client.post(f"/v1/scan-jobs/{job_id}/submit", json={}).status_code == 409


def test_changed_file_restarts_upload(client, data_dir):
    job_id = register(client)
    old = os.urandom(CHUNK)
    up = init(client, job_id, "room-a/meta.json", len(old))
    put(client, up["upload_id"], 0, old)
    client.post(f"/v1/uploads/{up['upload_id']}/complete", json={})

    new = os.urandom(CHUNK + 5)  # room was rescanned
    again = init(client, job_id, "room-a/meta.json", len(new))
    assert again["upload_id"] != up["upload_id"] and again["next_chunk"] == 0
    for i, c in enumerate(chunks_of(new)):
        put(client, again["upload_id"], i, c)
    client.post(f"/v1/uploads/{again['upload_id']}/complete", json={})
    assert (data_dir / "jobs" / job_id / "room-a" / "meta.json").read_bytes() == new


def test_empty_file(client, data_dir):
    job_id = register(client)
    up = init(client, job_id, "room-a/poses.jsonl", 0)
    assert client.post(f"/v1/uploads/{up['upload_id']}/complete", json={}).status_code == 200
    assert (data_dir / "jobs" / job_id / "room-a" / "poses.jsonl").read_bytes() == b""


@pytest.mark.parametrize("path", ["../evil.txt", "/etc/passwd", "room-a/../../x", "C:/x", "room-a//x", ""])
def test_unsafe_paths_are_rejected(client, path):
    job_id = register(client)
    r = client.post(f"/v1/scan-jobs/{job_id}/files",
                    json={"relative_path": path, "size_bytes": 1, "chunk_size": CHUNK})
    assert r.status_code == 400


def test_windows_separators_are_normalised(client, data_dir):
    job_id = register(client)
    up = init(client, job_id, "room-a\\meta.json", 3)
    put(client, up["upload_id"], 0, b"abc")
    client.post(f"/v1/uploads/{up['upload_id']}/complete", json={})
    assert (data_dir / "jobs" / job_id / "room-a" / "meta.json").read_bytes() == b"abc"


def test_unknown_ids_are_404(client):
    assert client.post("/v1/scan-jobs/nope/files",
                       json={"relative_path": "a/b", "size_bytes": 1, "chunk_size": CHUNK}).status_code == 404
    assert put(client, "nope", 0, b"x").status_code == 404
    assert client.post("/v1/uploads/nope/complete", json={}).status_code == 404
    assert client.post("/v1/scan-jobs/nope/submit", json={}).status_code == 404


def test_viewer_and_file_download(client):
    job_id = register(client)
    up = init(client, job_id, "room-a/coverage.ply", 3)
    assert client.get(f"/v1/scan-jobs/{job_id}/files/room-a/coverage.ply").status_code == 404  # not finished yet
    put(client, up["upload_id"], 0, b"ply")
    client.post(f"/v1/uploads/{up['upload_id']}/complete", json={})
    assert client.get(f"/v1/scan-jobs/{job_id}/files/room-a/coverage.ply").content == b"ply"
    assert client.get(f"/v1/scan-jobs/{job_id}/files/../homescan.db").status_code in (400, 404)
    assert client.get(f"/v1/scan-jobs/{job_id}/files/job.json").status_code == 404
    page = client.get(f"/view/{job_id}")
    assert page.status_code == 200 and "HomeScan preview" in page.text
    assert client.get("/view/nope").status_code == 404
    assert "House 12" in client.get("/").text
