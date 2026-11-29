# Evaluation

These numbers come from the authors' own test sets and simulations. They check that the rules do not regress; they are not evidence that Subtext helps people. Not measured: whether the keep list helps listeners, recognition accuracy on real speech, and listening to a tab's sound on a physical device.

- Rules take about 1 ms per line. That is processing time, not the delay on a real device, which we have not measured.
- The authors wrote and labelled the authored sentences. The independent and Probe A sets are frozen. [Corpora and protocol](../data/eval/README.md) · [Evaluation plan](EVALUATION_PLAN.md)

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

Three minutes cannot know a person. These are simulated results. Practice shows what happened and labels tentative evidence. Firm statements need stronger evidence from longer use. [Simulation method and thresholds](MODEL.md#9-what-the-numbers-say-and-what-that-means-for-the-product)
