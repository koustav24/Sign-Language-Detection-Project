# Sign Language Detection Project

Signa Studio is a React and TypeScript workspace for tracking hand and upper-body landmarks in ASL, BSL and ISL sessions, with static fingerspelling recognition. It opens with an analyzable sample image. **Start camera** switches to a local webcam. The browser requests no audio.

**[Live demo on Vercel](https://sign-language-detection-project.vercel.app/)** · **[Project report (PDF)](docs/Sign-Language-Detection-Report.pdf)**

The report starts at the linked table of contents and covers system architecture, the MediaPipe landmark pipeline, static classification and calibration, deployment, and functional tests.

## How to Demo

1. Open the [Vercel demo](https://sign-language-detection-project.vercel.app/). Under **Sample frame**, select **ASL letter A photo** to check recognition without a camera.
2. For live A or B, select **ASL**, click **Start camera**, allow access, then hold the sign steady. Use **Train a sign** only if the built-in rules miss your signing angle.

## Output

These live webcam captures show the built-in ASL result and its insertion into the Sentence Builder. The camera images are cropped for privacy.

![Live ASL A: hand-landmark overlay, A in the recognized-letter panel, and ABA in Sentence Builder](docs/assets/asl-a-output.jpg)

*ASL A recognized with the built-in rules. Sentence Builder shows ABA.*

![Live ASL B: hand-landmark overlay, B in the recognized-letter panel, and ABAB in Sentence Builder](docs/assets/asl-b-output.jpg)

*ASL B recognized with the built-in rules. Sentence Builder shows ABAB.*

## Run locally

Use Node.js 22.18 or newer and npm. From this directory run:

```sh
npm ci
npm run dev
```

On Windows, use PowerShell and run `npm.cmd ci` then `npm.cmd run dev -- --host 127.0.0.1` in the project folder. Open the URL printed by Vite. Webcam capture requires localhost or HTTPS. The two MediaPipe model bundles, sample images and fonts ship with the project. The preparation script verifies both model checksums and copies the matching WASM files from the installed SDK. A running build loads all tracking assets from its own origin.

## Folder architecture

```text
src/
  main.tsx                React entry point
  styles.css              Tailwind, theme tokens and responsive studio layout
  languages/profiles.ts   Language names, framing rules, references and voice locales
  languages/recognition.ts Static ASL geometry, calibrated nearest-examples model and hold filter
  studio/
    Studio.tsx            Workspace, language switching and camera controls
    Viewport.tsx          Camera, sample selector, canvas and overlay controls
    Telemetry.tsx         Measured FPS, inference time and channel availability
    Detection.tsx         Recognized letter and separate MediaPipe handshape telemetry
    useRecognition.ts     Per-frame recognition subscription and transcript commits
    Transcript.tsx        Editable transcript, clipboard and Web Speech controls
    Reference.tsx         Language resources and tracking sample selection
    Dataset.tsx           Personal sign training, landmark inspector and sequence capture
    useRecorder.ts        Language-scoped, 30-frame landmark captures and export
    Drawer.tsx            Keyboard-accessible modal drawer
    preferences.ts        Validated, persistent workspace preferences
  vision/
    useCamera.ts          Permission, device selection and media-track lifecycle
    useVision.ts          Frame scheduling, worker messaging and subscriptions
    loadAssets.ts         Shared, validated model downloads with byte progress
    landmarks.worker.ts   MediaPipe two-hand and pose inference
    associate.ts          Unique anatomical hand slots and pose plausibility
    normalize.ts          Wrist normalization, pose anchoring and feature packing
    draw.ts               Mirrored, aspect-correct canvas renderer
    types.ts              Feature layout and worker protocol
public/
  models/                 Pinned hand/gesture and lite pose model bundles
  media/                  Single-hand and bimanual tracking inputs
  runtime/                Matching WASM runtime files and notices
scripts/prepare-vision.mjs
tests/                    Geometry regressions and production browser tests
```

## Using the studio

- Choose **ASL**, **BSL** or **ISL** to change the framing guidance, reference source, recorder namespace and speech locale. The same two-hand tracker stays active during a live language switch. Before camera capture, the two-handed profiles select the full-body sample.
- Use the **Sample frame** menu to compare one-hand tracking with both hands and a visible upper body. The worker analyzes both images using the same models as the webcam. Camera FPS appears during live capture. Latency includes both landmark tasks and feature extraction for the processed frame.
- Toggle **Landmarks**, **Bounds**, **Pose** and **Mirror** independently. Mirroring affects display geometry only. The ring at each classified wrist visualizes the model’s raw handshape score.
- **Reference** opens the active language’s framing guide and an educational visual resource. **Dataset** displays all 21 points in each normalized hand slot. With the camera running, enter a label and record 30 consecutive frames containing at least one hand. Export the session as JSON before reloading. Theme, language, overlays and personal sign examples persist in this browser; sequence exports and transcript contents do not.
- The sentence editor supports selection-aware spaces and backspace, clear, copy, voice selection, speech rate and playback. The browser supplies the available voices. Online voices are marked in the selector.

## Feature contract

The worker runs MediaPipe Gesture Recognizer with `numHands: 2`. Its landmark graph supplies 21 points per hand. Pose Landmarker Lite supplies a single signer’s body landmarks. Both run in a classic worker with separate OffscreenCanvas contexts. The main thread sends one ImageBitmap at a time, resizes the inference input to a maximum edge of 960 pixels, and keeps the original video resolution for display. Frame delivery follows decoded video frames with an animation-frame fallback. The canvas updates on each result and React telemetry updates at most eight times a second.

| Float indices | Content | Coordinate system |
| --- | --- | --- |
| 0–62 | Anatomical left hand, points 0–20 in xyz order | Wrist origin, 3D hand bounding-box diagonal |
| 63–125 | Anatomical right hand, same order | Wrist origin, 3D hand bounding-box diagonal |
| 126–128 | Nose | Shoulder midpoint origin, shoulder-distance scale |
| 129–131 | Left shoulder | Same body coordinates |
| 132–134 | Right shoulder | Same body coordinates |

For a hand landmark, the worker converts y to image-width units using height/width, subtracts landmark 0 and divides by the Euclidean diagonal of the 3D axis-aligned bounding box. An absent hand occupies 63 zeros. A five-entry presence mask distinguishes missing observations from a valid origin. The body anchor group requires two visible, distinct shoulders. A hidden nose is individually zero-padded. Zero-size geometry produces finite zeros.

The frame also carries both wrist offsets in shoulder coordinates and the two-dimensional displacement between wrists in mean hand diagonals. These preserve hand placement and separation after wrist centering. Body-relative wrist depth comes from the pose wrist when visible. A missing depth uses zero. Original image-space landmarks remain available for rendering.

The document downloads the WASM binary and both model bundles with same-origin credentials. Setup reports byte progress and validates each binary before transferring it to the worker. Sample changes, camera starts and retries reuse the completed downloads. Network timeouts measure inactivity. Vite fingerprints the classic worker so its protocol stays in sync with the UI after a deployment.

Live capture prefers a hardware WebGL delegate. If the GPU delegate throws, the worker retries on the CPU. If it stops responding during startup or inference, the studio replaces that worker with a CPU worker and reuses the camera stream. Single-frame samples use WASM on the CPU. The footer identifies the active delegate. Tracking throughput depends on hardware and input size.

Downstream consumers use the typed frame subscription in `useVision`. A null frame marks a source reset. A temporal classifier can maintain a 30-frame window over this stream, and a WebSocket adapter can serialize the same features without sending video.

## Recognition demo

1. For a quick camera-free check, choose **Sample frame → ASL letter A photo**. The application processes the photo with MediaPipe and runs the built-in ASL rules on its landmarks. Still images do not add letters to the transcript.
2. For live recognition, switch to **ASL**, click **Start camera** and allow camera access. Keep one hand centered, palm facing the camera and upright. For A, fold all four fingers into a fist with your thumb upright along the index-finger side, not across the front. Hold the sign steadily for about one second.
3. The **Recognized letter** field shows a stable match; continuing the hold inserts it once in **Sentence builder**. Briefly lower your hand before repeating a letter.
4. If your signing angle is not recognized, keep the camera on and open **Train a sign**. Select the intended letter, then capture at least three slightly different examples. Close the Dataset panel, lower the hand briefly and sign again. For BSL/ISL, capture with both hands. Examples are stored in local browser storage, separately by language and website origin; no video or photos are saved by training.

The built-in path uses 3D hand-landmark rules for **A, B, I, L, V and Y** and rejects unfamiliar shapes rather than always guessing. It is a limited demo, not a full alphabet classifier. The personal model learns static letter/digit examples with a nearest-examples algorithm. BSL and ISL have no bundled alphabet model, and personal labels only become recognizable after training. Both models are static, not continuous language translation: motion letters such as ASL J and Z, words, dynamic sequences and gloss refinement are not supported. MediaPipe's general handshape and its confidence are shown separately; that confidence does not measure sign accuracy.

The bundled ASL A photo is [A@InForward.jpg](https://commons.wikimedia.org/wiki/File:A@InForward.jpg) by Mario Carneiro, unchanged, under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).

## Verification

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
npm run preview
```

The browser suite serves the production build. It exercises real WASM inference on the bundled images, a deterministic live MediaStream, bimanual capture and export, language changes during capture, permission denial, track cleanup, theme switching, mobile overflow and transcript controls. To use an installed Chrome browser, set `PLAYWRIGHT_CHANNEL=chrome` before running the browser suite. Restart the dev server after editing worker code to rebuild the classic worker bundle.

## DevOps: automated checks and deployment

[GitHub Actions](https://github.com/koustav24/Sign-Language-Detection-Project/actions/workflows/ci.yml) runs on pushes and pull requests. It sets up Node.js 24, installs the exact dependency versions from the lockfile with `npm ci`, runs `npm test`, and checks that `npm run build` succeeds. Open a run and select **Test and build** to see the individual step logs.

Vercel builds and deploys the site independently from the GitHub integration. The Actions workflow does not deploy the site or block Vercel deployments.

## Sources and assets

- The hand landmark and static handshape outputs come from the [Google MediaPipe Gesture Recognizer](https://developers.google.com/edge/mediapipe/solutions/vision/gesture_recognizer?tab=Web). The project includes the [version 1 FP16 gesture bundle](https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task).
- Body tracking uses [Google MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker?tab=Web) and the [version 1 FP16 lite pose bundle](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task).
- The two-hand frame is Google’s MediaPipe test image [male_full_height_hands.jpg](https://storage.googleapis.com/mediapipe-assets/male_full_height_hands.jpg).
- The built-in ImageGen tool produced the single-hand calibration frame, stored in `public/media/open-palm.jpg`. Its skeleton, boxes and scores are computed at runtime.

<details><summary>Calibration image prompt</summary>

Use case: photorealistic-natural. Asset type: a single wide 16:9 studio photograph used as a calibration frame for sign-language hand tracking. Close-up of one realistic adult human hand held upright, palm facing the camera, all four fingers comfortably spread with clear space between them and thumb extended sideways. Five natural digits, straight relaxed wrist and slender bare forearm entering from below, slightly angled from bottom right towards center. The hand is exactly in the center of the frame, middle fingertip about 14% from the top, base of palm about 75% down. No face or body. Warm medium-brown skin with natural fine lines, distinct soft apricot light across the palm and a subtle violet edge light. Background is a softly lit deep desaturated indigo-purple photography studio, smooth violet gradient and gentle photographic falloff. Real editorial photography, striking clean silhouette, airy space on both sides of the hand. No text, graphics, labels, drawings, landmarks, boxes, objects, other people or hands. The image is the raw unmarked hand photograph only.

</details>
