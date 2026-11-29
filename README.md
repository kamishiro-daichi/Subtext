# Subtext

**Missed sounds mean lost key words. Subtext listens on your device and keeps them in view: times, places, amounts, a "not".** It also offers replies you can say, so a dropped sound is less likely to break the conversation.

Built for the [Firebase Hybrid AI Hackathon](https://firebasehybridaihackathon.devpost.com/). Web (Chrome) app. Open source, Apache-2.0. Live: https://subtext.subtext-hack.workers.dev

![Keep list](docs/images/01-keep-list.png)

## What it does

When the speaker says "the midterm has been moved to room 204, not the main hall", two items stay on your screen after the sound is gone: **has been moved to room 204** and **not the main hall**. Each item keeps the place where it first appeared.

| Mode | What you get |
| --- | --- |
| **Follow a video or a call** (desktop Chrome) | Choose the sound of a browser tab. Subtext keeps small words that turn a sentence around ("can't", "unless", "only"), places, every time, day and amount, and what you are told to do. **What word?** lists the last six seconds of words. |
| **Follow a conversation** | Plain-English meaning, replies you can say or show, and a read-back of any time, day or amount using only the words that were said. A correction is read back as the new value beside the old one. |
| **Read a message** | Paste an email or chat. Subtext lists what it asks of you and explains phrases such as "circle back" in place. |
| **Try a recorded one** | A practice conversation with three fictional speakers. A judge can use it with no microphone. |

Nothing is counted or scored. In the video and conversation modes nothing is stored: the list lives on the screen.

![Conversation replies](docs/images/03-conversation-replies.png)

## How Firebase AI Logic is used

Firebase AI Logic runs Gemini Nano in the browser. The model only rephrases. Rules decide what is kept, and rules check every time, day and amount the model returns. The code is in [`src/ai/firebase-sdk.ts`](src/ai/firebase-sdk.ts).

1. **Device first.** With Gemini Nano available, the model restates a line in plain words and refines replies. The app keeps the answer only if every time, day and amount matches what was said. A badge shows where each result ran: AI off, On-device AI, or cloud.
2. **Cloud, with limits.** Only fictional practice lines, only after the user agrees, behind App Check (reCAPTCHA Enterprise) and a Remote Config switch (`cloud_enabled`, `cloud_model`).
3. **No silent cloud.** The SDK can send an `ONLY_ON_DEVICE` request to the cloud when the browser has no on-device model. The app checks `LanguageModel.availability()` first and discards any `in_cloud` result on the private path.

![How it works](docs/images/06-how-it-works.png)

## Try it in three minutes

1. Open the live site in desktop Chrome and choose **Follow a conversation**. With no microphone, type a line you heard, such as `the midterm has been moved to room 204, not the main hall`.
2. Choose **Read a message**, then **Try an example**.
3. Choose **Try a recorded one** for a practice conversation with three fictional speakers.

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

## Why it matters

Listeners can know every word and still lose the one that matters. In a study of conversations across 12 languages, listeners asked a speaker to repeat or clarify about once every 1.4 minutes [(Dingemanse et al., 2015)](https://pmc.ncbi.nlm.nih.gov/articles/PMC4573759/). Subtext helps with the part that is easy to lose and hard to ask about. Captions give everyone every word; in [one lab study](https://pubs.asha.org/doi/full/10.1044/2025_AJA-25-00018), listeners combining time-locked sound with delayed, imperfect text reported more fatigue than those without captions. That is why the video mode shows a short list instead of every word.

## How it is built

Static Vite and TypeScript PWA, no server of our own, Cloudflare Workers static assets, Firebase on the free plan. Rules extract what is kept ([`src/rules`](src/rules), English and Japanese). A listener model decides how much help to show ([model](docs/MODEL.md), [system model](docs/SYSTEM_MODEL.md)). The TypeScript model matched its Python reference to within 1e-6 on a fixed sequence ([test](tests/listener.test.ts)).

## Where the text goes

| Input | Preferred route | If Nano is unavailable |
| --- | --- | --- |
| Other people's speech, pins, and **What was that?** | Guarded on-device inference only | Rules and offline dictionary |
| Bundled fictional demo | Prefer on-device | Free Gemini cloud tier if the cloud gate permits it, otherwise rules |
| One standalone term missing from the offline dictionary | Prefer on-device | Free Gemini cloud tier if the cloud gate permits it, otherwise no generated definition |
| Your own pasted text | Guarded on-device rewrite with up to two intent checks | Review the locally redacted text and explicitly consent to send it once. The cloud gate must also permit the request. |
| Real user's twin summary with a real meeting or a demo viewed as **You** | Guarded `ONLY_ON_DEVICE` recap | Rules ordering |
| Fictional persona's twin summary with bundled demo lines | Demo path, prefer on-device | Gemini cloud only when the cloud gate permits it, otherwise rules ordering |
| In my language | An authored gloss when available, then guarded Gemini Nano | The on-device desktop Chrome Translator if the pair is ready, otherwise an unavailable message |
| Practice recap | Guarded `ONLY_ON_DEVICE` recap with the listener summary | Gemini cloud may receive only consented bundled fictional lines and a fixed instruction when the cloud gate permits it. The result shows the exact sent text. Otherwise, rules ordering. |
| Spoken practice answers | On-device recognition and local answer matching | Use the tap options. Spoken answers are never saved or sent. |

Cloud inference requires all four conditions: an affirmative age check (18+), confirmation that you are outside the EEA, UK and Switzerland, an internet connection, and the Remote Config switch `cloud_enabled`. A time zone starting with `Europe/` defaults to cloud off. Remote Config also selects `cloud_model`. A quota failure leaves the available on-device and rules paths usable.

Before any AI call that includes other people's text, the app checks `LanguageModel.availability() === 'available'`. It accepts only on-device responses to that request. The app accepts an AI-adjusted line only after deterministic verification and keeps the original visible or one tap away.

## Evaluation

What is measured and what is not:

- Rule precision and recall on typed text, in the tables below. The authors wrote and labelled the sentences; the independent and Probe A sets are frozen.
- Rules take about 1 ms per line. That is processing time, not the delay on a real device, which we have not measured.
- Not measured: whether the keep list helps people, recognition accuracy on real speech, and listening to a tab's sound on a physical device (covered by automated tests with stubbed speech).

[Corpora and protocol](data/eval/README.md) · [Evaluation plan](docs/EVALUATION_PLAN.md) · [Status](docs/STATUS.md)

<!-- evaluation:start -->

P / R are precision and recall. A dash means there is no measurement or the denominator was zero.

**Authored typed text · 384 labelled sentences**

| Pin kind | English P / R | Japanese P / R | Combined P / R |
|---|---:|---:|---:|
| `request` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `deadline` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `number` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `name` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `condition` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `correction` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `question_to_me` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |

**Independent typed text · 100 labelled sentences**

| Pin kind | English P / R | Japanese P / R | Combined P / R |
|---|---:|---:|---:|
| `request` | 83.3% / 100.0% | 92.3% / 100.0% | 88.0% / 100.0% |
| `deadline` | 90.9% / 100.0% | 100.0% / 100.0% | 95.0% / 100.0% |
| `number` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `name` | 100.0% / 100.0% | 100.0% / 92.9% | 100.0% / 96.3% |
| `condition` | 100.0% / 90.0% | 100.0% / 90.0% | 100.0% / 90.0% |
| `correction` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `question_to_me` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |

**Probe A typed text · 68 labelled sentences**

| Pin kind | English P / R | Japanese P / R | Combined P / R |
|---|---:|---:|---:|
| `request` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `deadline` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `number` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `name` | 100.0% / 90.0% | 100.0% / 90.0% | 100.0% / 90.0% |
| `condition` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `correction` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `question_to_me` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |

**Authored on-device speech recognition** is unmeasured.

**Independent on-device speech recognition** is unmeasured.

**Probe A on-device speech recognition** is unmeasured.

<!-- evaluation:end -->

Run `npm run evaluate` to inspect the results, `npm run evaluate:update` to refresh the tables, and `npm run evaluate:check` to check the baseline and table freshness.

### Listener-model simulation

On 2026-11-22 the reference simulation was rerun with the recalibrated prior. It used 400 simulated listeners per case. One case missed corrections four times as often and figures about twice as often as its own average. The comparison case was an average simulated listener. Each simulated meeting had 30 lines.

| After | Early guesses for corrections / figures | False early guesses | Firm statements for corrections / figures | False firm statements |
| --- | --- | --- | --- | --- |
| One practice | 15% / 24% | Up to 13% | 1% / 2% | 0% |
| Practice and three meetings | 67% / 41% | Up to 20% | 22% / 7% | Up to 2% |
| Practice and ten meetings | 97% / 62% | Up to 22% | 63% / 10% | Up to 1% |

Three minutes cannot know a person. These are simulated results. Practice shows what happened and labels tentative evidence. Firm statements need stronger evidence from longer use. [Simulation method and thresholds](docs/MODEL.md#9-what-the-numbers-say-and-what-that-means-for-the-product)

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
