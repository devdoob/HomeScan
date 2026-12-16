# HomeScan: project context and handoff

This file carries the context from the planning/build session that created this repo, so a new
Claude Code session (e.g. in VS Code on Usman's laptop) can continue. Read `README.md` too: it has
the capture file formats and the upload API contract.

## Working with the owner

- Owner: Usman, software developer in Islamabad, Pakistan (experienced; ThingsBoard/IoT background).
- He often writes by voice in Urdu, which may arrive in Devanagari (Hindi) script. **Reply in Urdu
  written in Urdu script, never in Hindi/Devanagari.** English is fine for code, docs and commits.
- He tests on a real Xiaomi Android phone and sends screenshots. Keep replies short and say plainly
  what is verified and what is not.

## Product idea

Agents hired per job scan rental homes with their phone; the listing gets a shareable 3D tour.
Target market: Pakistan first, Android-first. Business: landlords/portals pay per tour, agents are
paid per approved scan. Full plan (scope, architecture, roadmap, risks) was written as a Claude doc:
https://claude.ai/artifact/QGo8Hz6GB2i5YV95frWcen

Roadmap: 2-week technical spike → MVP (capture app, GPU pipeline, web viewer, admin QA) → pilot →
agent marketplace (booking, payouts via JazzCash/Easypaisa) → scale.

## Decisions already made

- Android app is **native Kotlin** (Jetpack Compose + ARCore), not Flutter.
- Processing uses **open-source, commercially usable** tools on our own GPU: COLMAP/GLOMAP (BSD) for
  camera poses and **gsplat (Apache 2.0)** for Gaussian splat training.
  - Never use the original Inria `gaussian-splatting` code or forks of it (non-commercial licence).
  - Avoid OpenSplat in the backend (AGPL-3.0) unless we are willing to publish changes.
  - Check the licence of any new research model before depending on it.
- Web viewer: three.js-based splat viewer; tour opens from a link, no app or login.
- Backend stack proposed in the plan: Python (FastAPI) + PostgreSQL, Redis job queue, S3-compatible
  storage + CDN. For the laptop prototype, plain disk storage and SQLite are fine.

## What exists now (this repo): Android capture app

Compiles (`./gradlew assembleDebug`, lint has no errors). Tested by Usman on his phone:
recording works, a room scored 97/100, and the on-device 3D preview showed ~27k points.

- Scan jobs with a room checklist; JSON-file repository (`data/`).
- Live AR scan per room (`ar/`): ARCore Recording API MP4, `poses.jsonl`, live guidance, quality score.
- Green coverage heat map while recording (`ar/CoveragePainter.kt`): 7 cm cells, depth API when
  supported, else plane hit tests + feature points. Saved as coloured `coverage.ply`.
- On-device 3D preview of `coverage.ply` (`viewer/`, `ui/ModelViewerScreen.kt`): orbit + pinch zoom.
  It is a coarse point cloud by design; the photoreal model must come from the server.
- Import an existing gallery video for a room (`importer/`): no poses, no metric scale.
- Chunked resumable upload with WorkManager (`upload/`), Wi-Fi only by default.

Not yet confirmed on device: whether the green heat map looks right on walls, and whether ARCore
tracking starts reliably (one screenshot showed "blank wall" guidance in a feature-rich scene before
recording). Uploads have never run against a real server.

## Server (`server/`): upload API done, pipeline not started

Usman's **laptop is the server**: Windows 11, Intel UHD graphics only, **no NVIDIA GPU**, so gsplat
training (step 5) needs a rented GPU. See `server/README.md` for run and phone-connection steps.

- Step 1 is built: Starlette + SQLite + disk in `server/app/main.py`, 16 tests pass, and a simulated
  16 MB upload over the LAN address round-tripped byte for byte. Not yet tested with the real phone.
- **The laptop's Windows Application Control policy blocks unsigned native DLLs.** FastAPI could not
  load (`pydantic-core`), hence Starlette. Do not work around the policy. Expect the same block for
  numpy/OpenCV; ffmpeg is not installed either. Decide with Usman where step 3 onwards should run.

1. **Upload API** (done) implementing the contract in `README.md` ("Upload API"):
   `POST /v1/scan-jobs` (upsert on `client_job_id`), `POST /v1/scan-jobs/{id}/files`,
   `PUT /v1/uploads/{id}/chunks/{index}` (verify `X-Chunk-Sha256`, 8 MB chunks),
   `POST /v1/uploads/{id}/complete`, `POST /v1/scan-jobs/{id}/submit`.
   `next_chunk` in the init response must report chunks already stored so uploads resume.
   Files arrive as `<roomId>/<file>`: live rooms have `capture.mp4`, `poses.jsonl`, `coverage.ply`,
   `meta.json`; imported rooms have `capture.<ext>` and `meta.json`.
2. **Connect the phone**: phone and laptop on the same Wi-Fi; build the app with
   `./gradlew installDebug -PapiBaseUrl=http://<laptop-LAN-IP>:8000` (debug builds allow plain HTTP);
   open the port in the laptop firewall. Verify one room uploads end to end.
3. **Ingest**: `capture.mp4` from live scans is an ARCore dataset; extract the camera video track
   with ffmpeg (`-map 0:v:0`), pick sharp frames, match them to `poses.jsonl` by timestamp
   (see README for pose convention and intrinsics scaling). Imported videos: frames only.
4. **Poses**: COLMAP/GLOMAP, seeded with ARCore poses for live scans; from scratch for imports.
5. **Train**: gsplat per room; compress the result for web delivery.
6. **Viewer**: web page with a three.js splat viewer (walk-through, orbit, zoom), opened by link.
7. Later: job status back to the app, QA scoring, aligning rooms into one house, auth (currently
   only an `X-Agent-Name` header), admin dashboard, marketplace.

## App follow-ups (lower priority)

- Calibrate `QualityThresholds` and the heat-map constants with real scans.
- Heat map shows through walls (no occlusion test).
- Upload should become a foreground service with a progress notification.
- The preview could use finer/round points; it will stay a rough preview.
- Capture screen has no visible debug info for tracking state; add if tracking problems persist.
