# HomeScan Android capture app

Agents use this app to capture rental homes room by room and upload them for 3D reconstruction
(COLMAP/GLOMAP + gsplat on the backend). It is the first piece of the HomeScan MVP.

## What it does

- **Scan jobs**: one job per property, with a checklist of rooms (presets: Living room, Bedroom, Kitchen…).
- **Live AR scan** (recommended): records the room with ARCore and writes, per room:
  - `capture.mp4`: ARCore Recording API dataset (camera video track plus ARCore sensor tracks)
  - `poses.jsonl`: one line per frame with the camera pose in metres
  - `coverage.ply`: rough coloured 3D point map of the covered surfaces, built on the phone (binary PLY,
    xyz float + rgb uchar, metres). The room card's "View 3D preview" opens it (drag to rotate, pinch to zoom).
  - `meta.json`: device, camera intrinsics, duration, quality score
- **Import video**: the agent picks an existing house video from the gallery. The app copies it, samples
  30 frames to check sharpness and brightness, and writes `meta.json` with `"source": "imported_video"`.
  These videos have **no poses and no real-world scale**, so the backend must solve camera positions
  from the images alone; that is slower and fails more often.
- **Live guidance** while recording: tracking lost, too dark, moving or turning too fast, blurry image,
  blank wall, plus a 12-segment coverage ring (one per 30° heading).
- **Green coverage heat map**: while recording, surfaces that were captured properly are covered by a
  smooth green wash in the camera view (7 cm cells; each good frame adds heat, 3 make a cell fully
  green; partly seen areas show faint yellow-green). Areas swept too fast, blurry or dark get no heat,
  so the agent knows where to point next. Uses the ARCore Depth API when supported, otherwise detected
  planes and feature points (`ar/CoveragePainter.kt`).
- **Quality score** after every room (0–100, pass at 70) with plain-language issues; the agent can scan
  again or save anyway.
- **Resumable upload**: WorkManager job, Wi-Fi only by default, 8 MB chunks, progress saved after every chunk.

## Build

Requirements: Android Studio or the Android SDK command-line tools, JDK 17. Live scanning needs an
ARCore-supported phone; ARCore is marked optional, so other phones can install the app and use
"Import video".

```bash
./gradlew assembleDebug                                    # debug build, API at http://10.0.2.2:8000
./gradlew assembleDebug -PapiBaseUrl=http://192.168.1.20:8000   # point a real phone at your laptop
./gradlew installDebug
```

`API_BASE_URL` is a BuildConfig field set in `app/build.gradle.kts`. Debug builds allow plain HTTP.

## Code map

| Path | Purpose |
| --- | --- |
| `data/` | `ScanJob`/`RoomScan` models, JSON-file `JobRepository`, `CaptureMeta` (meta.json), settings |
| `ar/CaptureController.kt` | ARCore session, camera config, MP4 recording, lifecycle, review/keep/discard |
| `ar/CaptureAnalyzer.kt` | Per-frame guidance, motion speed, coverage, stats for the score |
| `ar/PoseLogger.kt` | Writes `poses.jsonl` |
| `ar/BackgroundRenderer.kt` | Draws the camera image with OpenGL ES 2 |
| `importer/VideoImporter.kt` | Gallery import, frame sampling, meta.json |
| `quality/` | Sharpness/brightness metrics and the scoring rules (`QualityThresholds` holds every tunable number) |
| `upload/` | Upload API client and WorkManager worker |
| `ui/` | Compose screens: jobs, job detail, capture, settings |

Files on the phone: `Android/data/com.homescan.capture/files/scans/<jobId>/<roomId>/`.

## Capture data format

`poses.jsonl` (live scans only), one JSON object per camera frame:

```json
{"i":0,"t_ns":81234567890,"tracking":"TRACKING","p":[0.01,-0.02,0.15],"q":[0.0,0.71,0.0,0.70]}
```

- `t_ns`: ARCore frame timestamp (nanoseconds).
- `p`, `q`: world-from-camera pose of the physical camera in the ARCore world frame. Metres; OpenGL
  convention (camera looks down −Z, +Y up); not display-rotated. To use in COLMAP, invert to
  camera-from-world and flip Y and Z to the OpenCV convention.
- Frames that were not tracking have no `p`/`q`.

`meta.json` fields: `source` (`live_arcore` | `imported_video`), `video_file`, `poses_file`, `duration_sec`,
`intrinsics` (fx, fy, cx, cy, image size of the ARCore texture stream), `metric_scale`, `quality_score`,
device and app version.

Backend notes for the live-scan MP4: it is an ARCore dataset, so extract the camera stream with
`ffmpeg -i capture.mp4 -map 0:v:0 ...`. Match frames to `poses.jsonl` by timestamp. If the video
resolution differs from `intrinsics.image_width/height`, scale fx, fy, cx and cy by the same ratio.

## Upload API

The app expects this contract (all JSON, header `X-Agent-Name`; add real auth before launch):

| Step | Request | Response |
| --- | --- | --- |
| Register job (upsert on `client_job_id`) | `POST /v1/scan-jobs` with `client_job_id`, `title`, `address`, `agent_name`, `rooms[]` (`room_id`, `name`, `source`, `quality_score`) | `{"job_id": "..."}` |
| Start a file | `POST /v1/scan-jobs/{job_id}/files` with `relative_path`, `size_bytes`, `chunk_size` | `{"upload_id": "...", "next_chunk": 0}` |
| Send a chunk | `PUT /v1/uploads/{upload_id}/chunks/{index}`, binary body, header `X-Chunk-Sha256` | 2xx |
| Finish a file | `POST /v1/uploads/{upload_id}/complete` | 2xx |
| Start processing | `POST /v1/scan-jobs/{job_id}/submit` | 2xx |

`next_chunk` lets the server tell a reinstalled app which chunks it already has. 5xx, 408 and 429 are
retried with exponential backoff; other 4xx errors mark the upload as failed.

## Known limitations (next steps)

- Uploads run as normal WorkManager work (10-minute windows, resumed automatically). A foreground
  service with a progress notification would make long uploads faster and visible.
- Quality thresholds are first guesses; calibrate `QualityThresholds` with pilot scans.
- No login yet: the agent name is sent as a plain header.
- Rooms are captured separately; the backend aligns them into one house.
