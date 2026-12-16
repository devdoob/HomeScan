# HomeScan server (laptop prototype)

Receives scans from the Android app. Implements the "Upload API" contract in the repo `README.md`.
Storage is plain disk plus SQLite; processing (frames, poses, splat training) is not built yet.

## Run

```powershell
cd server
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Check it: open `http://localhost:8000/health`. `GET /v1/scan-jobs` lists every job with per-file
upload progress.

Tests: `.\.venv\Scripts\python -m pytest -q`

## Connect the phone

1. Phone and laptop on the same Wi-Fi. Find the laptop's Wi-Fi address with `ipconfig`
   (the "Wireless LAN adapter Wi-Fi" IPv4 address, e.g. `192.168.1.9`; ignore virtual adapters).
2. Allow the port through Windows Firewall once, from an **administrator** PowerShell:
   ```powershell
   New-NetFirewallRule -DisplayName "HomeScan server" -Direction Inbound -Protocol TCP -LocalPort 8000 -Action Allow -RemoteAddress LocalSubnet
   ```
   This applies on every network profile but only accepts devices on the same network.
3. On the phone's browser open `http://<laptop-ip>:8000/health`; it must show `{"status":"ok"}`.
4. In the app open Settings (gear icon) and set **Server address** to `http://<laptop-ip>:8000`.
   No rebuild is needed when the laptop's address changes. To change the built-in default instead,
   build with:
   ```powershell
   .\gradlew installDebug -PapiBaseUrl=http://<laptop-ip>:8000
   ```

## Where files go

`data/` (git-ignored; override with the `HOMESCAN_DATA_DIR` environment variable):

```
data/homescan.db                       SQLite: jobs, rooms, uploads, received chunks
data/jobs/<job_id>/<roomId>/<file>     finished files (capture.mp4, poses.jsonl, coverage.ply, meta.json)
data/jobs/<job_id>/<roomId>/<file>.part  file still being uploaded
data/jobs/<job_id>/job.json            written on submit: job, rooms and file list
```

## Behaviour worth knowing

- Chunks are written straight into the `.part` file at their offset; the database records which
  ones arrived. `next_chunk` is the first missing index, so uploads resume after an app reinstall
  or a server restart.
- Asking to start a file that already exists with a different size discards the old copy
  (the room was rescanned).
- A wrong `X-Chunk-Sha256`, a wrong chunk length or an unsafe `relative_path` returns 400.
  `complete` or `submit` with chunks or files missing returns 409. The app does not retry 4xx.
- No authentication: anyone on the Wi-Fi can upload. Fine for the laptop prototype only.

## Why Starlette and not FastAPI

This laptop's Windows Application Control policy blocks unsigned native DLLs, which stops
`pydantic-core` (required by FastAPI) from loading. Starlette is the pure-Python layer FastAPI is
built on, so moving to FastAPI on a real server later is a small change. The same policy is likely
to block numpy/OpenCV here, which matters for the ingest step.
