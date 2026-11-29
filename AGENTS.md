# AGENTS.md

Instructions for coding agents (Codex and others) working in this repository.
Read `docs/SPEC.md` before writing code. This file holds the rules that must never be broken; the spec holds what to build.

## What this is

A static PWA for the Devpost "Firebase Hybrid AI Hackathon". Working name: **Subtext** (will change; keep the name in one constant).
It helps people follow real conversations without studying: it listens on the user's own device, keeps the points that matter as "pins" (requests, deadlines, numbers, names, conditions, corrections, questions to me), gives the least help this person needs (`docs/MODEL.md`), and keeps the moments they handled.
Rules extract, the listener model decides how much help, AI phrases the hardest cases, rules verify.

- Deadline: **2026-11-30 14:00 PST** (2026-12-01 07:00 JST). `docs/REVIEW_V7.md` and `docs/WORKORDER_V8.md` are done; the current fix list is `docs/REVIEW_DS.md`. Visual rules come from the design system in `docs/design/system/project/` (start with its `README.md`).
- One developer. Scope is fixed in `docs/SPEC.md` §3. Do not add features outside it.
- Judges may score from the video and description alone, so the hybrid switch must be visible on screen. A judge alone must be able to use the real thing in three minutes: the practice meeting (`docs/PRACTICE.md`) is that path.

## Hard rules (privacy and cost)

1. **Other people's words never leave the device** (one exception: the interpreter, rule 20). Meeting transcripts, pins from them, and "What was that?" use on-device processing only.
2. **`ONLY_ON_DEVICE` is not a guarantee by itself.** In `firebase@13.4.0` (`@firebase/ai`), when `window.LanguageModel` does not exist (mobile Chrome, Safari, Firefox) no on-device adapter is created and every mode, including `ONLY_ON_DEVICE`, is sent to the cloud. Therefore: call a model with other people's words **only after** `LanguageModel.availability(...) === 'available'`. If it is not, use rules only. Also discard any result whose `response.inferenceSource === 'in_cloud'` on that path (second layer).
3. **Speech recognition is on-device or off** (one exception: the interpreter, rule 20). Use `SpeechRecognition` with `processLocally = true`, and start only when `SpeechRecognition.available({ langs, processLocally: true })` returns `'available'`. Never fall back to server-based recognition. If unavailable, disable meeting mode and say so.
4. **Never store or send audio.** Keep text only, in IndexedDB, with a "Delete everything" button. Raw transcript storage is off by default.
5. **Cloud (Gemini free tier) only for:** (a) the bundled fictional demo meeting, (b) a single dictionary-miss term, (c) the user's own text after per-use consent and local redaction, (d) the practice meeting's fixed fictional lines with fixed instructions (for round 3, both variants together), when on-device AI is unavailable and the user agreed for that practice; never the user's name, answers, model, summary or chosen variant (`docs/PRACTICE.md`, `docs/OPEN_QUESTIONS.md`). Before any cloud call: the user has confirmed "18 or older" and "not in the EEA, UK or Switzerland", and Remote Config `cloud_enabled` is true. Default the region answer to "cloud off" when the time zone starts with `Europe/`.
6. **Zero cost.** No billing account, ever. Firebase stays on the Spark plan. Do not add Cloud Functions, Firestore-backed servers, paid APIs, or anything that needs a card. No custom domain. A 429 from the cloud must degrade to "on-device and rules only", not break the app.
7. **No server of our own.** Static files on Cloudflare Workers static assets (no Worker script). No analytics SDK, no third-party CDN, self-host fonts.
8. **No secrets in the repo.** Firebase config and the reCAPTCHA site key come from `.env.local` (git-ignored). Commit `.env.example` only. Never print or commit keys, tokens, or personal data.
9. **Render text safely.** User text and model output go through `textContent`. No `innerHTML`, no `eval`, no inline scripts. Keep the CSP in `public/_headers` strict; the only third-party script origin is reCAPTCHA.
10. **The model has no tools and takes no actions.** Accept only schema-shaped output, then verify it with rules (evidence strings must appear in the source sentence; numbers must match after normalization). Always keep the original text visible. Never auto-send anything.
11. **Label AI output.** Every AI-adjusted line shows that it was adjusted and where it ran (badge from `response.inferenceSource`: `on_device` / `in_cloud`).
12. **Do not collect or infer** race, nationality, health, diagnosis, emotion, or anything about third parties. Explain expressions, never people: never show, store or infer where a speaker might be from, their dialect, accent or group; no feature detects grammar features of any ethnic variety. Language is chosen by the user. No voice output, except the bundled fictional practice script spoken with the browser's built-in speech synthesis (prefer `localService` voices); never speak model output, never imitate a real person. No fraud or "pressure" detection in this version.
13. **No obfuscation, no hidden behavior, no anti-tamper code.** This is Apache-2.0 open source.
14. Declare any pre-existing code that is not ours. Do not use third-party logos or copyrighted assets.
15. **The listening twin is personal data about the user** (`docs/TWIN.md`). Store only numbers (counts, model parameters, snapshots), word states, dictionary ids, session timestamps, and memories made of slot-type descriptions plus the user's own titles and notes; never meeting text, other people's names from real conversations, or audio. A real user's twin summary goes only into requests that passed the on-device guard of rule 2, never into a request that can reach the cloud, never into term or rewrite requests. There is no exception: the twin summary never reaches the cloud, not even in the practice. The twin models the user only, never another participant. Statements describe behaviour ("you often ask again after numbers"), never conditions, diagnoses, scores or comparisons with other people. Everything it holds is visible, correctable, exportable and deletable by the user.
16. **English first.** Every file in this repository that is not app content is written in English: docs, comments, commit messages, tool UIs. Japanese is allowed only as app content (UI strings, dictionary, rules, demo script, evaluation data) and as quoted examples of Japanese input inside an English document that describes the Japanese rules. The demo, the README and the video use English.
17. **Help, never impersonation; honesty about uncertainty.** The listener model (`docs/MODEL.md`) chooses help and values successes; it never speaks for the user (repair phrases are text the user says), never claims more than its evidence (early guesses are labelled and removable), and never compares a person with other people. Follow `docs/RESPONSIBLE_USE.md`: no feature whose main use would harm people who are not the user.
18. **Translation stays on the device** (one exception: the interpreter, rule 20). A line or gloss is translated into the user's language only by Gemini Nano through Firebase AI Logic after the guard of rule 2, or by the Chrome Translator API, both on the device; fictional practice lines may also use the practice cloud route of rule 5 (d). Never Google Cloud Translation or another cloud translation service (rules 1 and 6). UI strings still come only from the i18n table.
19. **Never score the person** (`docs/FEEDBACK_SAFETY.md`). No score, grade, percentage, rank, level, streak or trend about the user, no list of misses after a conversation, no comparison with others, no measure of voice, intonation, face or gaze. Feedback names the task, not the person; successes stay and misses fade; at most one suggestion per memo; reflection is optional, one minute, never on a conversation marked hard or tired and never in quiet hours; rest mode follows the user's own taps (3 of the last 5 marked hard or tired) and asks for less.
20. **The interpreter is the one place where other people's words may reach the cloud, and only with agreement for that conversation** (owner decision, 2026-11-28: a learner abroad uses a phone, and phone browsers have no on-device speech recognition or model). `Follow a conversation` explains what the other person says, in plain English or translated into the user's language, and offers replies the user could say. On a device with on-device recognition and Gemini Nano it uses those and nothing leaves the device (`ai.interpret` checks the device first, whatever was agreed). Elsewhere it stays off unless the build sets `VITE_INTERPRETER_CLOUD=paid`, which the owner sets only when the project is on the paid Gemini tier: on the free tier Google may use submitted content to improve its products and tells developers not to submit personal information, and another person's voice or words are exactly that. With that setting it may use the browser's own speech service and Gemini through Firebase AI Logic, only after a sheet has said, before anything is heard, what goes where and that the user should tell the other person first, and only after the usual cloud gate (rule 5: adult, region, Remote Config). The badge shows where each result ran (rule 11). In a browser with no speech recognition at all (Firefox, Brave) the same sheet may instead offer the audio route: one short clip per turn (at most 15 seconds, recorded only while someone speaks) goes to Gemini through Firebase AI Logic for transcription and translation and is dropped once sent; this is the only exception to rule 4's "never send audio", and audio is still never stored. Where recognition runs on the device, the sheet may also offer the sound of a browser tab the user shares (a video call, or a video or lecture in watch mode, which lists what to keep instead of replies): only the sound track is kept, it goes only to on-device recognition, and this source is never offered on the cloud speech or audio routes. Nothing from an interpreted conversation is stored: no record, no memo, no learning. Replies are text the user says or shows (rule 17); no voice output (rule 12). The ready-made replies, the notes on expressions and the readbacks of times and amounts come from rules and send nothing; a model's replies are accepted only after `checkedReplies` (`docs/INTERPRETER.md`). The user's own words in the "Say something else" box are translated on the device only (rule 18). Every other screen keeps rules 1, 3 and 18 unchanged, and their tests stay.

## Stack

- Vite + TypeScript (strict), no UI framework unless the spec is updated. PWA with a Service Worker that caches static app files only.
- `firebase@13.4.0`: `firebase/ai` (Firebase AI Logic, `GoogleAIBackend`), `firebase/app-check` (`ReCaptchaEnterpriseProvider`, limited-use tokens), `firebase/remote-config`.
- Pin the cloud model name via Remote Config (`cloud_model`, default `gemini-3.5-flash-lite`). Do not hard-code Gemini 2.5 names.
- `Intl.Segmenter` for word segmentation. No kuromoji, no model files in the repo or on Cloudflare (25 MiB per-file limit; also against our hosting rule).
- Deploy: `wrangler deploy` with `assets.directory = ./dist`.

Verified SDK facts (from the installed type definitions):
`InferenceMode.{PREFER_ON_DEVICE,ONLY_ON_DEVICE,ONLY_IN_CLOUD,PREFER_IN_CLOUD}`; `getGenerativeModel(ai, { mode, onDeviceParams: { createOptions, promptOptions: { responseConstraint } }, inCloudParams })`; `model.initializeDeviceModel(onProgress)` must run inside a user gesture; `result.response.inferenceSource` is `'on_device' | 'in_cloud'`; `getAI(app, { backend, useLimitedUseAppCheckTokens: true })`. On-device input limit is 9,216 tokens, single-turn text only.

## Commands

```
npm ci
npm run dev        # local dev server
npm run build      # tsc --noEmit && vite build  (must pass before every commit)
npm test           # unit tests for rules and slot checks (add with the rules)
npm run deploy     # build + wrangler deploy
```

`tools/day1-checks/` is a separate small Vite app with its own `package.json`. It measures what this device can do. Do not import from it; copy code if needed.

## How to work

- Small commits, each building and passing tests. Conventional, descriptive messages.
- Rules live in `src/rules/<lang>/` as data plus pure functions, with tests beside them. Every rule change runs the evaluation set (`data/eval/*.jsonl`); a drop in precision fails CI.
- UI strings go through one i18n table (`en` default, `ja`). No runtime machine translation of UI.
- Accessibility is part of "done": real `<button>`/`<a>`/`<label>`, visible focus, 44px targets (except phrase links inside a sentence, which WCAG 2.5.8 exempts; the row keeps a full-size control for the same action), 4.5:1 contrast, `prefers-reduced-motion`, works at phone width.
- If a browser API is missing, show a plain sentence saying what is off and why. Never fail silently and never switch to a less private path.
- When something in the spec cannot be done as written, write the question in `docs/OPEN_QUESTIONS.md` instead of guessing on privacy, cost, or legal points, skip only that part, and continue with the rest.
