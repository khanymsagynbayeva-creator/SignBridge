# SignBridge — communication research prototype (v0.3)

**Status:** exploratory, AI-assisted codebase. Built as a **demo for testing and iteration**, not as a deployed sign-language translator or validated accessibility product.

## What works in the demo

1. **Hand-gesture → phrase**: turns on a webcam (after permission), uses MediaPipe Hand Landmarker to extract 21 keypoints per hand (up to 42 total), then lets a user collect 24 samples of a **custom static pose** with a label and assigned phrase. A small nearest-neighbour classifier attempts to recognize those user-taught poses; the user can add a prediction to the conversation timeline. Training data is stored in browser localStorage and can be exported/imported as JSON.
2. **Speech → captions**: uses the browser's Web Speech API *when supported*. Typed caption fallback is always available. Language menu includes English, Russian and Kazakh, but speech-engine coverage varies.
3. **Text → speech**: uses the browser's built-in speech synthesis, with optional language selection. Sample phrase buttons fill the text box.
4. **Conversation timeline**: aggregates recognized custom gesture phrases, microphone captions, typed captions and speech output; export as plain text.

## New in v0.3: temporal gesture lab

- Keep static recognition and existing one-/two-hand training unchanged. Import legacy v0.1/v0.2 JSON arrays or a new v3 JSON object containing both datasets.
- With camera enabled, scroll to **Teach a movement**. Enter a distinct label and phrase, click **Record movement**, wait for GO, then perform a movement over approximately 2 seconds. Train 3–5 independent repetitions per class, starting in a similar pose. Keep the same number of hands visible throughout. This records landmarks, not video.
- Train two clearly different movements (e.g. move an open palm horizontally across the image versus vertically). Then click **Recognize movement**, wait for GO and repeat one. The result is a manually segmented prediction; no live continuous motion segmentation is implemented. Add a matched phrase to the conversation manually.
- Motion features include the existing static shape vector, wrist displacement from the initial frame relative to initial palm scale, and palm direction. Clips are resampled to 24 frames (67 features for one hand; 140 for two). Banded DTW compares sequences; a motion floor, distance cutoff and ambiguity margin reject some unfamiliar inputs. Thresholds are heuristic, not calibrated; unknown rejection is not guaranteed.
- For evaluation enter the expected label (or UNKNOWN) before each new recognition attempt, separate from training clips. The panel logs observed accuracy and DTW computation time (not camera-to-output latency). Export CSV before refreshing; trial log is in-memory. No measured performance claims are supplied. Avoid training on test attempts.
- Local browser storage is limited; export JSON often. If importing a legacy static array, existing motion classes are kept; a v3 import replaces both datasets. Keep earlier backups. The app uses no new paid APIs or packages.
- For developer tests run `node tests/test_core.js` and `node tests/test_motion.js` with Node.js installed (optional, not needed for normal use). Synthetic unit tests do not establish camera accuracy.

## Start on Windows

1. Unzip the project folder.
2. Open the extracted folder containing run_local.py. Have Python 3 installed (no extra Python packages needed).
3. Double-click **`start_windows.bat`**, or open PowerShell in the extracted folder and run `python run_local.py`.
4. Open `http://127.0.0.1:8765/index.html` if a browser does not open automatically.
5. Use Chrome or Edge and allow camera/microphone when prompted. An **internet connection is required for initial loading of MediaPipe's JavaScript/WASM and model** (hosted by jsDelivr/Google). Do not use a `file://` URL for the webcam demo.

## Suggested 5-minute test

- Try `03 Text → voice`: type a message, click Read aloud (no camera required).
- Try `02 Speech → captions`: allow microphone, say a short sentence. If unsupported, type a sentence and add it to the conversation.
- Try `01 Gesture → phrase`: enable camera; wait for the hand skeleton; enter label `Open palm`, phrase `Hello!`; hold an open hand and click **Record this pose**. Record a distinct pose, e.g. `Fist` mapped to `Please wait`. Return to an open palm; if the prediction is steady, add the recognized phrase.
- Export or copy the conversation and (optionally) export your gesture training JSON.

## Limitations, claims and ethics

- **NOT a sign-language translator.** Natural sign languages are full languages; recognizing hand landmarks from a single frame cannot capture continuous movement, facial grammar, linguistic context, or real sign meaning. The demo only maps manually trained static poses and segmented movements to manually entered phrases.
- No pretrained sign vocabulary and no accuracy claims. Matches have a simple pose-similarity score, **not a calibrated confidence probability**. Camera angle, lighting and hand size may affect results.
- **Camera data**: processed in the user's browser by MediaPipe; the app contains no backend and does not upload frames. MediaPipe package may collect usage metrics (see its official privacy notice). **Speech recognition**: browsers may route microphone audio to a remote recognition service; do not use confidential material. **Local gesture training** is kept in browser localStorage and is erased with Clear all / browser data reset. A manual JSON export is user-initiated.
- Not tested with sign-language users; no safety, accessibility or reliability guarantees; not suitable for sensitive or emergency communication.
- Do not describe this as *real-time sign-language translation* on a CV. Suitable verified wording after personal testing: "Built an AI-assisted browser proof of concept combining MediaPipe hand landmarks and user-trainable static gesture-to-phrase mapping with speech captions and text-to-speech; evaluating accuracy and accessibility."

## Technology

Plain HTML, CSS and JavaScript; MediaPipe Tasks Vision Hand Landmarker (`@mediapipe/tasks-vision@1.2.3`) loaded dynamically from jsDelivr; Google MediaPipe hand model; browser Web Speech API; localStorage; Python standard-library HTTP server. Camera processing runs locally, while browser speech processing may not.

## Attribution and development disclosure

This initial codebase was generated with the assistance of ChatGPT (OpenAI) at the user's request in December 2026. **Before applying to internships**, the student should run the demo, test the features, inspect/debug the source code, and accurately describe her own contributions. Credit the external MediaPipe library and browser speech APIs as dependencies; do not claim to have trained a sign-language model.

## Next research steps

Consult sign-language users and linguists; identify a specific sign language (e.g. Kazakh Sign Language), define narrow use cases; acquire consented, representative video datasets; add time-sequence and facial/body modeling; define ethically reviewed evaluation metrics; accessibility testing; improve device compatibility and privacy.

## Official references

- MediaPipe web guide: https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker/web_js
- MediaPipe web setup: https://ai.google.dev/edge/mediapipe/solutions/setup_web
- MDN Web Speech API: https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API
- MDN camera permissions: https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia


## v0.2 — experimental two-hand static classification

- One-hand vectors retain 63 features and remain compatible with v0.1 saved data.
- Two-hand vectors contain 132 features: 126 normalized hand coordinates, 2 relative wrist displacement coordinates and 4 planar palm-direction features. Hands are ordered by the model's handedness labels, not detection order. Frames with ambiguous handedness are skipped.
- The classifier compares samples of the same dimensionality only. Train separate labels for one- and two-hand variants. The distance cutoff is an initial heuristic, not a calibrated probability or validated accuracy.
- Export your existing training JSON before upgrading. Replace app.js, gesture_core.js and index.html together, then reload the page on the same localhost origin. The existing localStorage key is retained.
- Tests: node tests/test_core.js. Synthetic landmark tests cover compatibility, ordering, relative geometry and matching; live camera and real-world accuracy require user testing.
- No new API, cloud service, or paid dependency was introduced.
