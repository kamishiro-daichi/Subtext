# Practice meeting: hands-on, voiced, and the twin's calibration

Status: 2026-11-22. Replaces the silent demo meeting as the judges' path. Builds on `docs/TWIN.md`. Script data: `data/practice/everyday.en.json` and `data/practice/en.json`. Reference screens: `docs/design/v3/practice.html`, `docs/design/v3/checkpoint.html`.

## Why

The demo meeting shows text appearing while the user watches. Nobody listens, nobody speaks, nothing about the user is learned: it is a video inside an app. A judge who opens Subtext alone, without a meeting to go to, must still be able to use the real thing in three minutes: hear people talk, lose track, be asked a question by name, answer out loud, and see Subtext adapt to them.

The practice meeting does that. It is also the best way to calibrate the listening twin: questions after each round give the twin real "caught" and "missed" answers instead of guesses from button presses.

## Two scenarios

- **Everyday: Weekend plans** (`data/practice/everyday.en.json`), shown first. Three friends plan a dinner. Round 2, "Between the lines", is about indirect phrases: its questions ask what someone probably meant, and the reveal shows the "usually means" gloss, never a claim about what the person really thinks.
- **Work: Team meeting** (`data/practice/en.json`).

The practice start offers both, Everyday first. The flow below is the same for both.

## Flow, about three minutes

1. **Start.** "Practice meeting, about 3 minutes, uses sound." One sentence: "Three people talk. Listen without reading. They will ask you something by name." The user's name comes from setup; without one, the user is told "In this meeting you are Sam". A line offers headphones. A mic check is offered when on-device speech recognition is available: "Say: Could you send the report by Friday? Actually, make it Thursday." The pin appears with Friday struck through, which proves the real pipeline with the user's own voice.
2. **Round 1, Planning, and Round 2, New words.** Three fictional colleagues speak with the browser's built-in voices. The words are not shown while they speak; a speaker strip shows who is talking. "What was that?" works as in a meeting. Once per round a colleague asks the user something by name; the app stops and the user answers out loud (on-device recognition) or picks a reply.
3. **After each round: two questions.** For example "What is the pilot budget?" The user answers out loud or taps one of three options. Then the round is revealed as a ledger, with "Caught" or "Missed" on the lines the questions were about, and "What you probably missed, rewritten for you" from the twin (AI, see below).
4. **Round 3, With Subtext.** Chosen from two variants by the twin's weakest features after rounds 1 and 2 (numbers and corrections, or new words and conditions). This round runs with Subtext's live help on: pins, glosses for words new to this user, and "Easy to lose" reasons. Two questions follow, as before.
5. **End.** "Your listening twin after this practice": first "What this practice showed", one line per kind of detail the questions asked about, describing what was caught or missed; then the early guesses as statements; then the words new to you, and three actions: "See how you listen", "Start a real meeting", "Practise again". On the same screen: "Listening as You / Alex / Mika" on the round 3 ledger, to compare.

## Voices

- `speechSynthesis` with one `SpeechSynthesisUtterance` per line. Prefer voices with `localService === true` for the script's language and require them for personal names and the adaptive round; pick up to three distinct voices for the three characters, otherwise vary `pitch` on one voice. Rate per round from the script (1.0, 1.1, 1.15). A "Slower" control lowers every rate by 0.15.
- Lines are short (under 15 seconds each) to avoid browsers cutting long utterances. The next line starts on `end` plus a 400 ms pause.
- Playback starts only from a user gesture. Pause, Resume and "What was that?" work during playback.
- If no voice is available, say so in one sentence and play the round as timed text with captions on; the questions still work.
- "Show captions" (off by default, remembered) shows each line as it is spoken, for anyone who needs it. The questions after a round are then marked "with captions" and do not count as misses for the twin.
- Never speak model output. Never imitate a real person. The characters and lines are fictional.

## Listening to the user

- The microphone is open only in answer windows: after a line addressed to the user, and during a question. Never while the app is speaking, so the app does not transcribe its own voices.
- Recognition is on-device only (`processLocally = true`, AGENTS rule 3). Without it, answers are taps; the practice still works on phones.
- An answer window lasts up to 8 seconds, shows the interim caption, and ends early on a final result.
- Matching a spoken answer: normalise with the existing rules (numbers, dates, labels such as 4D, dictionary terms) and compare with the options' `accept` values; otherwise compare words. If no option matches, show what was heard and ask the user to tap.
- Spoken answers are never stored and never sent anywhere. Only "caught" or "missed" per question reaches the twin.

## What the twin learns from practice

The observations and their likelihoods are defined in `docs/MODEL.md` §4; the table below is the plain-language summary.

| Event | Update |
|---|---|
| Question answered wrongly | A selected wrong option supplies the failure kind for a direct label when the target line has a matching slot. |
| “I'm not sure” | Appears in the practice facts without a diagnostic label. |
| Question answered correctly | Direct “not missed” label on the target slot. |
| "What was that?" during a round | As in a meeting: credit 1/n over the previous 15 seconds |
| A term in a target line, question missed | That term becomes unknown |
| Captions were on | Nothing from that round's questions |

The end screen shows per-kind facts for this practice, followed by early guesses the user can dismiss.

## AI in the practice

- At each round's reveal, and on "What was that?" in round 3: "What you probably missed, rewritten for you" (task `recap` from `docs/TWIN.md`) from the round's flagged lines and the twin summary.
- On-device first: guarded `ONLY_ON_DEVICE` (AGENTS rule 2).
- When on-device AI is unavailable: the cloud, only if the cloud gate is passed and the user agreed for this practice. The agreement sheet appears once, at the start of the practice, and says: Google receives fixed fictional practice lines and a generic task instruction. The listener model and its summary, the user's name, and answers stay on this device. Google's free Gemini tier may use the text to improve products and people may read it. Under each cloud result, "What was sent" shows the exact fictional input and system instructions.
- Otherwise: the rules ordering, labelled "Rules only".
- The source badge shows where each result ran. This makes the hybrid switch visible for every judge, with or without Gemini Nano.

## Optional: room view in 3D

Only after every other step is done, and the first thing to cut. A lazy-loaded Three.js scene above the speaker strip: a table and three abstract figures drawn as ink outlines on paper white, no faces, no textures, flat shading. The speaking figure's outline thickens; when the user is asked something, the view turns to the user's seat. Static image with `prefers-reduced-motion`, the 2D speaker strip when WebGL is unavailable, at most 200 KB gzipped, no assets from the web. The 2D speaker strip remains the accessible source of truth.

## What this is not

- Not a hearing test, not an assessment, not a diagnosis. Copy never says "test", "score" or "level"; it says "practice", "caught", "missed".
- No timers on answers beyond the 8-second microphone window (the user can always tap instead), no streaks, no rankings.
- The practice uses English only in this version.
