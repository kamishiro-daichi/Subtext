# Subtext

**Missed sounds mean lost key words. Subtext listens on your device and keeps them in view: times, places, amounts, a "not".** It also offers replies you can say, so a dropped sound is less likely to break the conversation.

[![License](https://img.shields.io/badge/license-Apache--2.0-0e3a47)](LICENSE) [![Live](https://img.shields.io/badge/live-subtext.subtext--hack.workers.dev-ffe14f)](https://subtext.subtext-hack.workers.dev) ![Firebase AI Logic](https://img.shields.io/badge/Firebase%20AI%20Logic-Gemini%20Nano-0e3a47)

Built for the [Firebase Hybrid AI Hackathon](https://firebasehybridaihackathon.devpost.com/). Web (Chrome) app. Open source.

![Subtext start screen](docs/images/02-start.png)

## What it does

When the speaker says "the midterm has been moved to room 204, not the main hall", two items stay on your screen after the sound is gone: **has been moved to room 204** and **not the main hall**. Each item keeps the place where it first appeared.

| Mode | What you get |
| --- | --- |
| **Follow a video or a call** (desktop Chrome) | Choose the sound of a browser tab. Subtext keeps small words that turn a sentence around ("can't", "unless", "only"), places, every time, day and amount, and what you are told to do. **What word?** lists the last six seconds of words. |
| **Follow a conversation** | Plain-English meaning, replies you can say or show, and a read-back of any time, day or amount using only the words that were said. A correction is read back as the new value beside the old one. |
| **Read a message** | Paste an email or chat. Subtext lists what it asks of you and explains phrases such as "circle back" in place. |
| **Try a recorded one** | A practice conversation with three fictional speakers. A judge can use it with no microphone. |

![Keep list](docs/images/01-keep-list.png)

Nothing is counted or scored. In the video and conversation modes nothing is stored: the list lives on the screen.

![Conversation replies](docs/images/03-conversation-replies.png)

## Repository layout

| Path | What is in it |
| --- | --- |
| [`src/interpret`](src/interpret) | Follow a video or a conversation: keep list, fixed places, recent words, replies, tab sound |
| [`src/rules`](src/rules) | English and Japanese rules that find negations, changes, times, days, amounts and requests |
| [`src/ai`](src/ai) | Firebase AI Logic, the on-device guard, routing, redaction and checks on model output |
| [`src/speech`](src/speech) | On-device speech recognition |
| [`src/model`](src/model), [`src/twin`](src/twin) | The listener model that decides how much help to show |
| [`src/practice`](src/practice), [`src/demo`](src/demo) | The recorded practice conversation with three fictional speakers |
| [`data`](data) | Dictionary of expressions, and the labelled sentences used to test the rules |
| [`tests`](tests), [`e2e`](e2e) | Unit tests and end-to-end browser tests at desktop and phone widths |
| [`docs`](docs) | System model, setup, responsible use, evaluation |

## Technology

![How it works](docs/images/06-how-it-works.png)

**Pipeline.** Everything in steps 1 to 4 runs in the browser.

| Step | What happens | Where in the code |
| --- | --- | --- |
| 1. Sound in | The sound of a browser tab (`getDisplayMedia`), the microphone, or typed text | [`src/interpret/tab.ts`](src/interpret/tab.ts) |
| 2. Recognition | Chrome's on-device `SpeechRecognition` with `processLocally = true`. Partial words arrive every few hundred milliseconds. | [`src/speech/index.ts`](src/speech/index.ts) |
| 3. Rules | English and Japanese rules find negations, conditions, changes, limits, times, days, amounts, places and tasks. | [`src/interpret/keep.ts`](src/interpret/keep.ts), [`figures.ts`](src/interpret/figures.ts), [`src/rules`](src/rules) |
| 4. Screen | Kept items go to 3 to 5 fixed places. Replies come from a situations table. Recent words are held in memory for 30 seconds. | [`slots.ts`](src/interpret/slots.ts), [`replies.ts`](src/interpret/replies.ts), [`recent.ts`](src/interpret/recent.ts) |
| 5. Model (optional) | With Gemini Nano, Firebase AI Logic rephrases a line. Rules check every time, day and amount before the answer is shown. | [`src/ai/firebase-sdk.ts`](src/ai/firebase-sdk.ts), [`guard.ts`](src/ai/guard.ts) |

**Stack.**

| Part | Technology | Role |
| --- | --- | --- |
| App | TypeScript, Vite, PWA with a Service Worker | Static files only; works offline after the first load |
| AI | Firebase AI Logic (`firebase/ai`), Gemini Nano via `InferenceMode` | Rephrases lines on the device |
| Abuse protection | Firebase App Check, reCAPTCHA Enterprise | Required for any cloud call |
| Switches | Firebase Remote Config | `cloud_enabled`, `cloud_model`; turns the cloud path off for everyone |
| Speech | Web Speech API (on-device only) | Turns sound into text without leaving the device |
| Storage | IndexedDB | Settings only. Nothing from a conversation is stored. |
| Hosting | Cloudflare Workers static assets | No server of our own, no billing account |
| Practice room | Three.js (bundled) | Three fictional speakers |
| Tests | Vitest, Playwright | Rules, flows at desktop and phone widths, offline use |

**Privacy by construction.**

| Input | Where it can go |
| --- | --- |
| Other people's speech and words | On-device recognition and, if present, Gemini Nano. The app checks `LanguageModel.availability()` first and discards any `in_cloud` result on this path. |
| Your own pasted text | On-device rewrite. A cloud rewrite needs a redacted preview and your agreement for that request. |
| Fictional practice lines | May use the Gemini free tier after you agree, behind App Check and the Remote Config switch. |
| Audio | Never stored or sent in the deployed build. |

Flowcharts of the pipeline, its states and the trust boundary are in [docs/SYSTEM_MODEL.md](docs/SYSTEM_MODEL.md).

## Design choices

1. **Rules decide, the model only rephrases.** What is kept comes from deterministic rules. A model can reword a line, and its answer is shown only if every time, day and amount matches what was said.
2. **An item stays where it first appeared.** Kept items go to 3 to 5 fixed places. Nothing slides or reorders while the talk goes on, so the eye can return to the same spot.
3. **Missed a word? Ask for the last six seconds.** **What word?** lists recent words newest first, from memory only, and clears them after 30 seconds.
4. **The device is checked before any model is called.** `LanguageModel.availability()` must say the model is available, otherwise only rules run. Any result marked `in_cloud` is discarded on the private path.
5. **Replies use only what was said.** A read-back repeats the time, day or amount in the speaker's own words, and a correction shows the new value beside the old one.
6. **Nothing is stored, nothing is scored.** The list lives on the screen. There is no score, rank or comparison with other people.

## How Firebase AI Logic is used

Firebase AI Logic runs Gemini Nano in the browser. The model only rephrases. Rules decide what is kept, and rules check every time, day and amount the model returns.

1. **Device first.** The app keeps the model's answer only if every time, day and amount matches what was said. A badge shows where each result ran: AI off, On-device AI, or cloud.
2. **Cloud, with limits.** Fictional practice lines only, only after the user agrees, behind App Check and the Remote Config switch.
3. **No silent cloud.** The SDK can send an `ONLY_ON_DEVICE` request to the cloud when the browser has no on-device model. The app checks availability first.

## Try it in three minutes

For what to look at and which lines to type, see the [judge guide](docs/JUDGE_GUIDE.md).

1. Choose **Try a recorded one** for a practice conversation with three fictional speakers. It needs no microphone and no speech pack.
2. Choose **Follow a conversation** and open **Type what they said**. Type a line you heard, such as `the midterm has been moved to room 204, not the main hall`.
3. Choose **Read a message**, then **Try an example**.

Live voice input is English only and needs the on-device English speech pack in desktop Chrome. It has not been tested on a real microphone, so the typed line and the recorded conversation are the paths verified for review. A [walkthrough video (2:56)](https://www.youtube.com/watch?v=MIG3H4aKJqc) ([mp4](docs/media/subtext-walkthrough.mp4)) shows the real app with scripted speech, with six short story scenes, then the app from the start screen to the memo. A [35-second screen recording](docs/media/subtext-screen-demo.mp4) of the live site shows the start screen, the listening screen and the memo.

For Gemini Nano use desktop Chrome 148 or later with the Chrome [built-in AI requirements](https://developer.chrome.com/docs/ai/prompt-api#review-the-hardware-requirements). Without it, the rules still work and the badge says **AI off**.

### Run locally

Node.js 22.12 or newer.

```sh
npm ci
npm run dev
npm run build
npm test
npx playwright install chromium
npm run e2e
```

Firebase setup is optional for the rules-only app and needed to test AI Logic. See [setup](docs/SETUP.md).

## Terms

| Term | Meaning here |
| --- | --- |
| Keep list | The few items Subtext holds on screen: a "not", a change, a limit, a time, a place, a task |
| Fixed place | One of 3 to 5 slots. An item stays where it first appeared. |
| What word? | Lists the words from the last six seconds, newest first, from memory only |
| Read-back | A reply that repeats a time, day or amount using only the words that were said |
| Badge | The label on screen that says where a result ran |

## What is and is not verified

Automated tests cover the rules, offline use and complete flows. We have not run a study with listeners, measured recognition on real speech, or timed the delay on a physical device. The rule scores and simulations are the authors' own checks, listed in [docs/EVALUATION.md](docs/EVALUATION.md). They are not evidence that Subtext helps people.

## Notices

**For the person using Subtext.** Tell everyone before starting a live conversation and share the participant notice. Follow the rules of the workplace, school, exam or interview venue. Use live help there only when it is permitted. Audio stays in the recognizer on this device and the app never saves or sends it. Records and word-book entries use this browser's local storage database. Saving the original transcript is off by default. You can remove one record in Records or clear all local app data in Settings.

**For participants.** This device is turning speech into text and marking key points locally. Your audio and words stay on this device. The user can keep selected text as a local record. Please say if you want the user to stop.

**For a cloud rewrite.** The consent sheet shows the redacted text that will be sent for that request. Google may use free-tier input and output to improve its products, and human reviewers may read it. Check the preview and omit personal, sensitive and confidential material. [Gemini API terms](https://ai.google.dev/gemini-api/terms)

**For a cloud practice recap.** If you agree at the start and the cloud gate permits the request, Gemini can receive only bundled fictional practice lines and the fixed recap instruction. Your model, spoken answers and real conversation never go with that request. **What was sent** under a cloud result shows the exact text. Google may use free-tier input and output to improve its products, and human reviewers may read it. [Gemini API terms](https://ai.google.dev/gemini-api/terms)

## Limitations

Noise and overlapping speakers can reduce recognition accuracy. The recognizer cannot tell participants apart, and the keep list can miss or misread details. Check the original before acting on it. **Not a medical tool.** [Responsible use](docs/RESPONSIBLE_USE.md)

## Licences and credits

- Code: [Apache-2.0](LICENSE).
- Prior work: the listener model's estimation idea comes from the author's earlier hackathon reader, FlexRead. Subtext changes its main assumption and reuses none of its code.
- Three.js for the practice room: [MIT](public/licenses/three.txt). Dictionary and evaluation data: [CC BY 4.0](data/SOURCES.md). Fonts Atkinson Hyperlegible and BIZ UDPGothic: SIL Open Font License, notices in [public/fonts](public/fonts).
- Firebase's JavaScript SDK and the build and test tools have their own licences. AI coding assistants were used during development.
