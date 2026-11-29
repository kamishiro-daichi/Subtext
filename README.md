# Subtext

Subtext helps you follow fast conversation when American English is your second language. It shows the last two lines of speech, highlights a changed detail and gives you a question you can ask in your own voice. Afterward, you can keep a memo of what people agreed. The listener model and real meeting words stay on your device.

Subtext is an open-source static PWA for the Firebase Hybrid AI Hackathon. It uses Firebase AI Logic, App Check and Remote Config.

## Who it is for

A colleague says “I will see if I can make it.” You know the words, but do you count them in for dinner? Studies of second-language English listeners distinguish understanding an indirect refusal or opinion from knowing its vocabulary. In one study, learners became quicker at interpreting implied meaning while their accuracy changed little. Subtext puts a short possible meaning beside the phrase while there is still time to ask. [Pragmatic comprehension study](https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/role-of-learning-environment-in-the-development-of-pragmatic-comprehension/46D374BA07F69B14B78374205AB2233E)

In conversations across 12 languages, listeners asked a speaker to repeat or clarify something about once every 1.4 minutes. They tended to ask the most specific question they could, so Subtext offers wording for a detail you can confirm or a part you want to hear again. [Dingemanse et al., 2015](https://pmc.ncbi.nlm.nih.gov/articles/PMC4573759/)

Real interaction also matters. Research links more intensive interaction to better comprehension of implied meaning, and a study-abroad study linked time spent speaking and reading outside class to gains in speed. Subtext lets you check a changed time or find your own words to ask again within that conversation. [Interaction and implied meaning](https://www.jbe-platform.com/content/journals/10.1075/ap.19008.sag) · [Language contact study](https://experts.nau.edu/en/publications/cognition-language-contact-and-the-development-of-pragmatic-compr/)

US higher education enrolled more than 1.17 million international students in 2024/25. Separately, American Community Survey estimates for 2019–2023 put the US population with limited English proficiency above 25 million. These figures describe the setting, and the groups overlap. [Open Doors data](https://global.lehigh.edu/news/lehigh-university-international-student-enrollment-2024-2025) · [ACS population estimates](https://boostlingo.com/resources/lep-state-map/)

## Evidence and limits

The tables below report precision and recall on text. We also compare the listener model to its Python reference, simulate listeners, and test complete browser flows. The scripted voices and conversations are fictional so others can repeat the same choices without recording anyone. We have no field trial, participant outcomes or deployment evidence. Recognition accuracy on real audio is still unmeasured.

The owner pilot will compare the same listener’s answers by question type with and without help, record when a repair phrase worked, and track how much help the same lines receive over two weeks. One person’s results describe that pilot only. [Research and validation plan](docs/RESEARCH.md)

## For judges

Live: https://subtext.subtext-hack.workers.dev

1. Open Subtext. On a device with local recognition, choose **Start a conversation**, inform the participants and confirm the notice. Ask someone to change a time in a sentence and watch the old value move under the new one.
2. On any browser, choose **Read a message** and then **Try an example**. The fictional message shows a request with its day, an amount, a condition and a written correction that moves the day; paste your own email or chat to read it the same way.
3. To try the conversation screen on your own, choose **Try a recorded one**, select **Everyday: Weekend plans** and begin. Follow the three fictional speakers through dinner plans. You can tap a reply when a friend asks you a question. With no local voice, the lines appear on a timer.
4. Choose **What was that?** to reopen a difficult line and its meaning. **Still lost** gives you words you can say to the speaker. If you used them and understood the answer, tap **I asked, and got it**.
5. Read the memo of what people agreed, then **Keep** or **Delete** it. The recorded conversation also offers **Check yourself** for anyone who wants to revisit the details.

The fictional conversations are in English. The interface and the offline explanations are available in English and Japanese. **Work: Team meeting** is the second scenario.

For Gemini Nano, use desktop Chrome 148 or later, at least 22 GB free on the Chrome profile drive, and either more than 4 GB VRAM or at least 16 GB RAM with four CPU cores. The browser also needs a supported operating system and a connection for the first model download. Speech recognition has a separate on-device language pack. [Chrome built-in AI requirements](https://developer.chrome.com/docs/ai/prompt-api#review-the-hardware-requirements)

### Run locally

Use Node.js 22.12 or newer (Node.js 24 LTS also works).

```sh
npm ci
npm run dev
npm run build
npm test
npx playwright install chromium
npm run e2e
npm run check:english
```

Open the localhost URL printed by Vite. Firebase setup is optional for the rules-only demo and required to test AI Logic. [Owner setup and deployment](docs/SETUP.md)

## Screenshots

The production-build screenshots use the real meeting flow with fictional recognition results supplied by Playwright. The browser has local speech stubs and no Firebase credentials. Regenerate all 20 images with `V8_CAPTURE=1 npm run e2e -- v8-screens`.

| Screen | English · desktop | English · phone | Japanese · desktop | Japanese · phone |
| --- | --- | --- | --- | --- |
| Start | [1280 × 800](docs/screenshots/v8/start-en-1280x800.png) | [390 × 844](docs/screenshots/v8/start-en-390x844.png) | [1280 × 800](docs/screenshots/v8/start-ja-1280x800.png) | [390 × 844](docs/screenshots/v8/start-ja-390x844.png) |
| Conversation with three cards | [1280 × 800](docs/screenshots/v8/during-en-1280x800.png) | [390 × 844](docs/screenshots/v8/during-en-390x844.png) | [1280 × 800](docs/screenshots/v8/during-ja-1280x800.png) | [390 × 844](docs/screenshots/v8/during-ja-390x844.png) |
| Explanation open | [1280 × 800](docs/screenshots/v8/explanation-en-1280x800.png) | [390 × 844](docs/screenshots/v8/explanation-en-390x844.png) | [1280 × 800](docs/screenshots/v8/explanation-ja-1280x800.png) | [390 × 844](docs/screenshots/v8/explanation-ja-390x844.png) |
| Repair you can say | [1280 × 800](docs/screenshots/v8/repair-en-1280x800.png) | [390 × 844](docs/screenshots/v8/repair-en-390x844.png) | [1280 × 800](docs/screenshots/v8/repair-ja-1280x800.png) | [390 × 844](docs/screenshots/v8/repair-ja-390x844.png) |
| Conversation memo | [1280 × 800](docs/screenshots/v8/memo-en-1280x800.png) | [390 × 844](docs/screenshots/v8/memo-en-390x844.png) | [1280 × 800](docs/screenshots/v8/memo-ja-1280x800.png) | [390 × 844](docs/screenshots/v8/memo-ja-390x844.png) |

### Earlier v7 review

These captures preserve the v7 first run, practice rounds, checkpoint feedback, end screen and ledger. They were collected before recorded conversations replaced the round-by-round flow.

| Screen | English · desktop | English · phone | Japanese · desktop | Japanese · phone |
| --- | --- | --- | --- | --- |
| Start | [1280 × 800](docs/screenshots/v7/start-en-1280x800.png) | [390 × 844](docs/screenshots/v7/start-en-390x844.png) | [1280 × 800](docs/screenshots/v7/start-ja-1280x800.png) | [390 × 844](docs/screenshots/v7/start-ja-390x844.png) |
| Practice intro | [1280 × 800](docs/screenshots/v7/intro-en-1280x800.png) | [390 × 844](docs/screenshots/v7/intro-en-390x844.png) | [1280 × 800](docs/screenshots/v7/intro-ja-1280x800.png) | [390 × 844](docs/screenshots/v7/intro-ja-390x844.png) |
| Round | [1280 × 800](docs/screenshots/v7/round-en-1280x800.png) | [390 × 844](docs/screenshots/v7/round-en-390x844.png) | [1280 × 800](docs/screenshots/v7/round-ja-1280x800.png) | [390 × 844](docs/screenshots/v7/round-ja-390x844.png) |
| Checkpoint feedback | [1280 × 800](docs/screenshots/v7/checkpoint-en-1280x800.png) | [390 × 844](docs/screenshots/v7/checkpoint-en-390x844.png) | [1280 × 800](docs/screenshots/v7/checkpoint-ja-1280x800.png) | [390 × 844](docs/screenshots/v7/checkpoint-ja-390x844.png) |
| Practice end | [1280 × 800](docs/screenshots/v7/end-en-1280x800.png) | [390 × 844](docs/screenshots/v7/end-en-390x844.png) | [1280 × 800](docs/screenshots/v7/end-ja-1280x800.png) | [390 × 844](docs/screenshots/v7/end-ja-390x844.png) |
| In Japanese open | [1280 × 800](docs/screenshots/v7/in-japanese-en-1280x800.png) | [390 × 844](docs/screenshots/v7/in-japanese-en-390x844.png) | [1280 × 800](docs/screenshots/v7/in-japanese-ja-1280x800.png) | [390 × 844](docs/screenshots/v7/in-japanese-ja-390x844.png) |

### Final-review captures

The following images preserve the seven-step final review before the v7 redesign. To reproduce those images, run `E2E_CAPTURE=1 npm run e2e` at revision `32844e5` with Playwright Chromium installed.

| Screen | Desktop | Phone |
| --- | --- | --- |
| Scenario picker | [1280 × 800](docs/screenshots/final/scenario-picker-desktop.png) | [390 × 844](docs/screenshots/final/scenario-picker-phone.png) |
| Everyday round 3, indirect replies | [1280 × 800](docs/screenshots/final/everyday-round-with-help-desktop.png) | [390 × 844](docs/screenshots/final/everyday-round-with-help-phone.png) |
| Everyday end | [1280 × 800](docs/screenshots/final/everyday-end-desktop.png) | [390 × 844](docs/screenshots/final/everyday-end-phone.png) |
| Work practice with help | [1280 × 800](docs/screenshots/final/work-round-with-help-desktop.png) | [390 × 844](docs/screenshots/final/work-round-with-help-phone.png) |
| Work end | [1280 × 800](docs/screenshots/final/work-end-desktop.png) | [390 × 844](docs/screenshots/final/work-end-phone.png) |
| Which part? | [1280 × 800](docs/screenshots/final/which-part-desktop.png) | [390 × 844](docs/screenshots/final/which-part-phone.png) |
| Repair phrase | [1280 × 800](docs/screenshots/final/repair-desktop.png) | [390 × 844](docs/screenshots/final/repair-phone.png) |
| Conversations that went well | [1280 × 800](docs/screenshots/final/conversations-that-went-well-desktop.png) | [390 × 844](docs/screenshots/final/conversations-that-went-well-phone.png) |
| Comfort zone | [1280 × 800](docs/screenshots/final/comfort-zone-desktop.png) | [390 × 844](docs/screenshots/final/comfort-zone-phone.png) |
| How you listen | [1280 × 800](docs/screenshots/final/how-you-listen-desktop.png) | [390 × 844](docs/screenshots/final/how-you-listen-phone.png) |

## How it works

A line can be hard on its own (**load**). Difficult lines can leave a backlog that makes the easy line after them hard (**overflow**). You can know you missed something and still find it hard to ask (**repair**).

1. Rules break a line into parts in five dimensions: Words, Figures, Logic, Changes and Pace.
2. The model starts with one overall tendency and five relative tendencies. Recent load decays over time.
3. Practice answers, requests to repeat, taps on the part you lost and repair responses update those estimates. A quiet window is evidence with its own likelihood.
4. The app uses uncertainty and the stakes of the line to decide how much help to show.
5. The model updates locally as you use it. You can inspect, correct, export or delete what it learned.

| Help | What appears |
| --- | --- |
| H0 | The ledger row |
| H1 | A reason the user can request in the rewind. Attention changes while the model's predicted understanding stays the same as H0. |
| H2 | Short glosses for unfamiliar words or indirect phrases |
| H3 | A plain restatement, verified against the original if AI is used |

The automatic policy chooses the smallest level that reaches the target. H0 wins its tie with H1. A text repair phrase appears when you choose **Still lost**, or for a high-stakes line with less than a 0.6 chance of understanding even at H3. Confirming that it worked can add a remembered moment.

Success value gives more weight to moments that were difficult for you and that you carried more of yourself. It orders the moments without exposing a score. **What went well** compares the help the same practice lines would get today with a snapshot at least seven days old, and shows an uncertain outline of what you can follow unaided at a calm pace. [Listener model](docs/MODEL.md)

## The listening twin

The local profile stores model numbers, word states, dictionary IDs, session dates and memories described by slot type. Memories may include the title or note you enter. The profile contains no meeting audio, transcript, identity of other real participants, or voice and health information. **How you listen** explains observations with their evidence. Alex and Mika are fictional listeners for comparing the same line without changing your profile. [Listening twin design](docs/TWIN.md)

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

The rule authors wrote and labelled the authored fixtures to test regressions in English and Japanese. The original 100 sentences share cue words with the rule definitions. The expanded set adds other phrasings and authored recognition-style text. The evaluator scores rule signals by kind. The ledger groups related signals into one row per utterance. The independent and Probe A corpora are frozen, and the current table reruns those same fixtures after rule changes. Actual on-device speech recognition remains unmeasured. [First independent scores](data/eval/independent/README.md) · [First Probe A scores](data/eval/probe-a/README.md) · [Evaluation corpora and protocol](data/eval/README.md)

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

Run `npm run evaluate` to inspect the results, `npm run evaluate:update` to refresh the tables, and `npm run evaluate:check` to check the authored precision baseline and table freshness.

### Listener-model simulation

On 2026-11-22 the reference simulation was rerun with the recalibrated prior. It used 400 simulated listeners per case. One case missed corrections four times as often and figures about twice as often as its own average. The comparison case was an average simulated listener. Each simulated meeting had 30 lines.

| After | Early guesses for corrections / figures | False early guesses | Firm statements for corrections / figures | False firm statements |
| --- | --- | --- | --- | --- |
| One practice | 15% / 24% | Up to 13% | 1% / 2% | 0% |
| Practice and three meetings | 67% / 41% | Up to 20% | 22% / 7% | Up to 2% |
| Practice and ten meetings | 97% / 62% | Up to 22% | 63% / 10% | Up to 1% |

Three minutes cannot know a person. These are simulated results. Practice shows what happened and labels tentative evidence. Firm statements need stronger evidence from longer use. [Simulation method and thresholds](docs/MODEL.md#9-what-the-numbers-say-and-what-that-means-for-the-product)

### Listening twin evaluation

The TypeScript posterior matched the Python reference on the fixed golden sequence to within `1e-6`. The sequence verifies the model update on simulated observations. [Golden test](tests/listener.test.ts) · [Python reference](tools/model-sim/golden_sequence.py)

The automated English demo replay passed. Each profile heard 15 lines and made three scripted asks. Alex gets the vendor gloss and flags the first condition. Mika flags the budget and deadline correction. The test also checks the early statements after the asks (three events for Alex’s conditions, and three for Mika’s numbers and two for Mika’s corrections). [Replay test](tests/twin-estimates.test.ts)

Owner pilot (to be filled by the owner). Record the fading-help comparison and the number of firm statements after each session. This pilot is one listener’s observation.

| Session | Practice lines offered help, now / reference | Firm statements |
| --- | --- | --- |
| 1 | Pending | Pending |
| 2 | Pending | Pending |
| 3 | Pending | Pending |

[Owner pilot procedure](docs/SETUP.md#run-the-listening-twin-pilot)

## Notices

**For the person using Subtext.** Tell everyone before starting a live conversation and share the participant notice. Follow the rules of the workplace, school, exam or interview venue. Use live help there only when it is permitted. Audio stays in the recognizer on this device and the app never saves or sends it. Records and word-book entries use this browser's local storage database. Saving the original transcript is off by default. You can remove one record in Records or clear all local app data in Settings.

**For participants.** This device is turning speech into text and marking key points locally. Your audio and words stay on this device. The user can keep selected text as a local record. Please say if you want the user to stop.

**For a cloud rewrite.** The consent sheet shows the redacted text that will be sent for that request. Google may use free-tier input and output to improve its products, and human reviewers may read it. Check the preview and omit personal, sensitive and confidential material. [Gemini API terms](https://ai.google.dev/gemini-api/terms)

**For a cloud practice recap.** If you agree at the start and the cloud gate permits the request, Gemini can receive only bundled fictional practice lines and the fixed recap instruction. Your model, spoken answers and real conversation never go with that request. **What was sent** under a cloud result shows the exact text. Google may use free-tier input and output to improve its products, and human reviewers may read it. [Gemini API terms](https://ai.google.dev/gemini-api/terms)

## Limitations

Noise and overlapping speakers can reduce recognition accuracy. The mic recognizer cannot tell participants apart, and the pins can miss or misread details. Check the original before acting on a pin or a rewrite. Live recognition depends on the browser's local language pack. **Not a medical tool.** [Responsible use](docs/RESPONSIBLE_USE.md)

## Licences and credits

- Subtext code is licensed under [Apache-2.0](LICENSE).
- Prior work: the listener model's estimation idea comes from the author's earlier hackathon reader, FlexRead (2nd EGH Hackathon). Subtext changes its main assumption and reuses none of its code.
- The practice room uses a bundled copy of Three.js. [MIT License](public/licenses/three.txt)
- Original dictionary and evaluation data are licensed under [CC BY 4.0](data/SOURCES.md).
- The self-hosted typefaces Atkinson Hyperlegible and BIZ UDPGothic are distributed under the SIL Open Font License. Their licence notices are in [public/fonts](public/fonts).
- Firebase's JavaScript SDK and the build and test tools are third-party dependencies with their own licences. The device checks and design references were present in this repository before the app implementation. AI coding assistants were used during development.

[Build specification](docs/SPEC.md) · [Implementation status](docs/STATUS.md) · [Device checks](tools/day1-checks) · [Design references](docs/design) · [Devpost draft](docs/DEVPOST.md) · [Video script](docs/VIDEO.md)
