# Probe A: a fresh set scored before tuning

68 fictional meeting sentences (34 English, 34 Japanese) written and labelled on 22 November 2026 by Claude, the reviewer of this project, after the rules had been tuned on the independent corpus. The rule author had not seen them when they were scored. About a quarter are written the way speech recognition returns text: lowercase, no punctuation, fillers.

Purpose: the independent corpus stopped being an untuned measure once its misses were used to improve the rules. This set shows how the improved rules do on sentences they have never met. Same label format and evaluation context as the other corpora. Negative instructions follow the v3 convention (one request), and ambiguous cases were left out.

All sentences are contributed under CC BY 4.0.

## First score, rules at `d53552f`

55 of 68 sentences were fully correct.

| Pin kind | English P / R | Japanese P / R | Combined P / R |
|---|---:|---:|---:|
| `request` | 100.0% / 71.4% | 100.0% / 100.0% | 100.0% / 86.7% |
| `deadline` | 100.0% / 100.0% | 100.0% / 66.7% | 100.0% / 83.3% |
| `number` | 50.0% / 100.0% | 66.7% / 100.0% | 57.1% / 100.0% |
| `name` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |
| `condition` | 71.4% / 83.3% | 100.0% / 100.0% | 83.3% / 90.9% |
| `correction` | 100.0% / 50.0% | 100.0% / 50.0% | 100.0% / 50.0% |
| `question_to_me` | 100.0% / 100.0% | 100.0% / 100.0% | 100.0% / 100.0% |

Each kind has between 6 and 15 labelled pins here, so one sentence moves a figure by several points. Read the table as "which kinds are weak", not as a precise rate.

After this scoring the misses were grouped into pattern classes and given to the rule author (`docs/REVIEW_V3_1.md`). Later scores on this set are tuned scores. The final hold-out set stays outside the repository until after the feature freeze.
