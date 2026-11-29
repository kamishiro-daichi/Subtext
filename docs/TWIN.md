# The listening twin

Status: 2026-11-22. This is the core of the product from v4 on. `docs/SPEC.md` §2–§4 and `AGENTS.md` rules 15–16 summarise it; this file is the design.

## Why this is the product

Every meeting tool gives every listener the same transcript or the same summary. People who hear the words but lose the meaning do not all lose the same things. One person loses numbers said quickly, another loses the jargon, another loses the "unless" in the middle of a long sentence. A summary written for the average listener is still noise for them.

Subtext keeps a **human digital twin of one capability: how this person listens**. The twin predicts which lines this person is likely to miss, acts on that before they ask, and learns from what they actually ask about. Pins without the twin are a meeting-notes feature. Pins chosen and explained by the twin are the product.

Why this needs hybrid AI, and not just a cloud model: the twin is personal data and the meeting is other people's speech. The only place both may be combined is the user's device. Gemini Nano, through Firebase AI Logic, rewrites "what you probably missed" from both on the device. The cloud only ever receives generic, non-personal requests: a single dictionary-missing word, or the fictional demo meeting with a fictional persona.

## What the twin is: a glass box

Three parts. The user can read and correct every one of them.

1. **Words.** For each dictionary term: unknown, learning or known, and where that came from (word check, hint opened, word book, user).
2. **Miss pattern.** How often the user asks again after a line with each feature, compared with how often they ask in general. Features: number, name, date or deadline, condition or "not", correction, unknown word, long sentence, question addressed to the user.
3. **Preferences.** The existing switches (short lines, annotate hard words) and the pin kinds the user removes often.

Not in the twin, ever: audio, transcript text, speaker identity, voice, emotion, health, diagnosis, ability scores, anything about other participants.

## Signals: only the user's own actions in this app

| Event | What it updates |
|---|---|
| A final line is heard | Exposure count for each feature the line has; terms seen (dictionary ids) |
| "What was that?" pressed | Each final line from the previous 15 seconds gets miss credit 1/n for its features |
| A row's "What was said" opened | That row's line gets miss credit 1 |
| Term sheet opened, second hint or meaning shown | That term becomes unknown (opened) or learning (meaning shown) |
| Term added to the word book | Learning |
| Setup word check: "I know this" / "Not sure" | Known / unknown for those terms; the user's word level |
| Setup: "What do you often lose track of?" (optional, multi-select) | Prior for those features, labelled "You told us" |
| A row removed | Preference against that kind. Not a miss |
| A term seen in 3 meetings without being opened | "Probably known", shown as a guess the user can correct |
| Statement answered "That's right" / "Not me" / "Forget this" | Locks, suppresses or resets that feature |
| Practice question missed or caught (`docs/PRACTICE.md`) | Miss credit 1 for the features of the question's target line, or exposure only. The strongest signal the twin gets |

Stored: counts, states, dictionary ids, timestamps of sessions. No text from the meeting.

## Estimates: superseded by `docs/MODEL.md`

From v6 the twin is the listener model in `docs/MODEL.md` (overall tendency, five relative tendencies, overflow, help levels, success value). The counting rules below are kept for history and for the v4 tests; new code follows `docs/MODEL.md`.

### v4 counting rules

- `base` = misses ÷ lines heard, never below 0.05 (0.1 before any data).
- For each feature f: `rate_f = (miss_f + k·prior_f) / (exposure_f + k)`, with `k = 4`. `prior_f = base`, or `2 × base` when the user ticked f in setup.
- `lift_f = rate_f / base`.
- A line is **probably missed** when it contains a predicted-unknown word, or a feature with `lift_f ≥ 1.5` that has evidence (`miss_f ≥ 3`, a setup answer, or "That's right").
- Every flag carries its reason in words: "number", "condition", "new word: baseline".
- A **statement** appears on the profile when `miss_f ≥ 3` and `lift_f ≥ 1.5`, worded as behaviour: "After a number, you ask 'What was that?' about 3 times as often as usual (7 times so far)." Setup answers appear as "You told us you often lose track of numbers."
- **Practice evidence (early guesses).** A missed practice question is a strong label, and one practice gives at most two questions per feature, so the rules above would show nothing after a practice. Therefore: a feature with at least one missed practice question, whose practice miss rate is above the user's overall practice miss rate, is an **early guess**. It flags lines (reason "Easy to lose") and appears as a statement worded with its count: "Early guess from practice: you missed 1 of 1 questions after a correction." Real evidence later confirms it (it becomes a normal statement) or replaces it. "Not me" removes it.
- **Word level.** Each dictionary entry gets `level` 1 (everyday work), 2 (business and team jargon) or 3 (specialist). The setup check shows 3 terms per level; the user's level is the highest level where they know at least 2 of 3. Unseen terms above that level are predicted unknown. If the setup check was skipped, practice sets it: terms in caught questions become known, terms in missed questions become unknown, and the word level becomes one below the lowest level among the missed terms.
- **Self-check.** Once the user has asked at least 10 times: of the lines the twin flagged, how many the user then asked about, and of the lines the user asked about, how many the twin had flagged. Shown as two plain sentences. This is the twin's honesty metric.

## What the twin changes

1. **Glosses before you ask.** From v6, glosses appear when the listener model chooses help level H2 or H3 for the row (`docs/MODEL.md` §5): for words that are new to this listener and for indirect phrases. At most two per row. Known words get none.
2. **"What was that?" becomes "What you probably missed".** Flagged lines from the last 30 seconds come first, newest first, each with its reason; then "Also said". When Gemini Nano is available on the device, the flagged lines are rewritten for this listener using the twin summary, checked by the intent check (F4), and labelled "Rewritten for you, on-device AI". The original words are one tap away.
3. **Records.** Two new groups: "You probably missed" (flagged lines the user did not ask about) and "Words to learn" (unknown or learning terms from this meeting).
4. **How you listen.** A profile screen: statements with evidence and three answers, the word list by state, the self-check, "Pause learning", "Export as JSON", "Delete my twin".

The twin never hides pins, never changes what the rules extract, never ranks anyone, never sends anything.

## AI: where the twin may go

The **twin summary** is a deterministic text of at most 60 words built from the twin, for example: "The listener may not know: baseline, sign-off. The listener often loses track of numbers and conditions. Prefer short lines and plain words."

| Request | Twin summary allowed? | Mode |
|---|---|---|
| Recap of a real meeting for the real user | Yes | Guarded `ONLY_ON_DEVICE` (AGENTS rule 2); otherwise rules only |
| Demo meeting viewed as a fictional persona | Yes (fictional) | Demo path, `PREFER_ON_DEVICE` through the cloud gate |
| Demo meeting viewed as "You" | Yes, but personal | Guarded `ONLY_ON_DEVICE`; otherwise rules only |
| Single dictionary-missing term | No | Existing term path |
| Rewrite of the user's own text | No | Existing consent path |

New task `recap`: input = the flagged lines and the twin summary; output schema `{ lines: [{ source: number, text: string }], glosses: [{ term: string, plain: string }] }`. Accept only if every `source` is a valid index, the intent slots of each `text` match the slots of its source line (names, numbers, dates, negation, condition), and every gloss term occurs in a source line. Otherwise show the rules ordering.

## Calibration by practice

Button presses in real meetings are weak and late evidence. The practice meeting (`docs/PRACTICE.md`) asks two questions after each round, so the twin learns from real "caught" and "missed" answers within three minutes, before the first real meeting. Round 3 is chosen from the twin's weakest features and runs with Subtext's help.

## Demo personas: the same meeting, two different listeners

From v6 the personas are fixed parameter sets of the listener model (`docs/MODEL.md` §10). The description below is the intent; the numbers there are binding.

Two fictional twins are bundled so the demo shows what no shared summary can:

- **Alex**, a new graduate: word level 1, loses track of conditions.
- **Mika**, an engineer listening in a second language: word level 3, loses track of numbers and corrections.
- **You**: the real twin, empty or seeded from setup.

The demo has a "Listening as" switch with these three. Switching re-renders the glosses and "What you probably missed" for the same meeting. When "You" is selected, pressing "What was that?" during the demo teaches the twin live, and the profile shows "Early guess, 2 times".

## Evaluation

- Unit tests for counting, attribution, thresholds, the word level and the self-check.
- Privacy tests: the twin store contains no meeting text; a real user's twin summary never appears in a request that can reach the cloud.
- Replay test: scripted presses for Alex and Mika over the demo produce the expected flags and statements.
- Owner pilot, small and labelled as such: three real listening sessions (a lecture video, or a meeting with the participants' consent). Report the self-check numbers and what the twin learned. One person is not a study; say so.
- No claims of clinical or educational benefit.

## Privacy and fairness

- About the user only. Never per speaker, no voice features.
- Behaviour, not conditions. No condition names, no scores, no comparison with other people.
- On this device only, in an IndexedDB store `twin`. Included in "Delete everything". Export as JSON. "Pause learning" and an off switch in Settings.
- On by default, with one sentence in setup: "Subtext learns which lines you ask about, on this device, so it can point them out next time. You can see and delete everything it learns."
