# Independent pin evaluation corpus

## Origin of the current 100 sentences

`en.jsonl` and `ja.jsonl` (50 sentences each) were written and labelled on 21 November 2026 by Claude, the AI assistant that also wrote `docs/SPEC.md` and reviews this project. Codex, which wrote the rules and the authored fixtures, did not see them before they were scored.

Two limits on the word "independent", stated plainly:

- The author wrote the cue table in `docs/SPEC.md` §5 that the rules started from, and read the authored fixtures to match the label format. The author did not use the rule code or its predictions when writing the labels, and the labels were fixed before the first scoring.
- After the first scoring, the misses were grouped into pattern classes and given to the rule author (`docs/REVIEW_V3.md`). Scores on this set after commit `bb68277` are therefore tuned-on scores. The first score below is the untuned one.

All sentences are fictional and contributed under CC BY 4.0.

### First score, rules at `bb68277`

| Pin kind | English P / R | Japanese P / R | Combined P / R |
|---|---:|---:|---:|
| `request` | 85.7% / 60.0% | 92.3% / 100.0% | 90.0% / 81.8% |
| `deadline` | 83.3% / 50.0% | 100.0% / 66.7% | 91.7% / 57.9% |
| `number` | 77.8% / 87.5% | 63.6% / 100.0% | 70.0% / 93.3% |
| `name` | 100.0% / 92.3% | 100.0% / 85.7% | 100.0% / 88.9% |
| `condition` | 58.3% / 70.0% | 70.0% / 70.0% | 63.6% / 70.0% |
| `correction` | 66.7% / 40.0% | 80.0% / 80.0% | 75.0% / 60.0% |
| `question_to_me` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |

### Labels that predate the v3 convention

The v3 work order decided that a negative instruction ("please don't share the draft") is one request with a negation, and that "hold off on X until Y" is a request with a condition. Three labels here were fixed before that decision and mark those sentences as a condition only: `independent-en-09`, `independent-en-48`, `independent-ja-18`. The labels are kept as written, so the rules lose request precision on these sentences. That is a known disagreement between the labels and the current convention, not a rule defect.

A fresh set scored before tuning at `d53552f` is in [`../probe-a/`](../probe-a/README.md). A separate hold-out set, kept outside this repository, is scored once after the feature freeze. Its result is reported in the project README next to these tables.

## Adding examples

Ask contributors who did not write or tune the rules to create and label original, fictional meeting sentences before they inspect the authored fixtures, rule implementation or predicted results. Include a mix of pin kinds, plain statements, and realistic false-positive cases. Finalize the labels before scoring, and record the origin and labelling process in the pull request. Use fictional names and situations and include only data you can contribute under [CC BY 4.0](../../SOURCES.md).

Save English examples in `en.jsonl` and Japanese examples in `ja.jsonl`, with one object per line. Use the following fields and the [shared evaluation context](../README.md).

| Field | Value |
| --- | --- |
| `id` | Number the rows in order from `independent-en-01` or `independent-ja-01` for each language. |
| `text` | The fictional meeting sentence in the selected language. |
| `lang` | `en` or `ja`, matching the file. |
| `pins` | Expected pin objects with `kind` and any labelled slots. Use an empty array for a sentence with no expected pins. |

Run `npm run evaluate` to score the independent examples separately and `npm run evaluate:update` to publish their table in the project README. The committed precision floor uses the authored fixtures. Collect any speech results from actual on-device recognition using the [shared speech protocol](../README.md#measure-the-speech-path).
