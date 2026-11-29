# Pin evaluation

The rule authors wrote and labelled the original 100 fictional examples in [authored/](authored/) using the same cue words as their rules. The v3 additions cover each revised pattern with different phrasings. They also include authored speech-style text with fillers and without punctuation, covering all seven pin kinds in both languages.

The [independent corpus](independent/README.md) and [Probe A](probe-a/README.md) were scored before the rule authors saw their examples, then used to identify rule gaps. Their READMEs record who wrote them and preserve those first scores. The project README reports current scores separately for each corpus.

## Corpus directories

The evaluator discovers every subdirectory with both `en.jsonl` and `ja.jsonl`. It reports Authored, Independent and Probe A first, then any other corpora in alphabetical directory order. Use sequential IDs within each language. Authored IDs start with `en-01` or `ja-01`, and other corpora prefix those IDs with the directory name, as in `probe-a-en-01`.

## What the script measures

For each sentence and pin kind, the script pairs expected pins with the rule engine's predictions. A pair must have the same kind and match every labelled slot. The authored fixtures can label normalized dates, the exact spoken deadline, numeric values in source order, negation, and the previous value when an utterance explicitly names it. A standalone correction labels the replacement on the correction pin. Each label and prediction can count toward one pair. Precision divides matches by predictions. Recall divides matches by labels. Combined metrics pool counts from both languages.

The evaluation uses 21 November 2026 at noon in the local calendar. The listener is Mika in English and 鈴木 in Japanese. The registered names are Mika, Rin, and Avery for English, and 鈴木, 田中, and 佐藤 for Japanese.

The scores describe deterministic extraction of each rule signal. The live ledger combines related signals from one utterance into a single row. The rule-engine and demo tests cover the displayed rows and corrections to an existing ledger.

- `npm run evaluate` prints the results for each corpus.
- `npm run evaluate:update` refreshes the results section in the project README.
- `npm run evaluate:check` checks README freshness and the committed authored precision floor. An authored precision drop for any language or combined pin kind fails the check.
- `npm run evaluate -- --write-baseline` records the current authored typed precision counts after labels and rule changes have been reviewed. CI also checks the previous committed floor when it is available.

## Measure the speech path

Use the [day-one speech check](../../tools/day1-checks/README.md) on a browser with on-device recognition and the appropriate language pack. Use a quiet room and a consistent microphone setup. Read each fictional fixture once, wait for final recognition, and write the resulting final text to a JSONL file under the fixture's ID. If recognition produces multiple final segments for one fixture, join them in order. Preserve recognition errors and use an empty string for a failed or silent result.

```jsonl
{"id":"en-01","text":"<actual final recognition result>"}
{"id":"ja-01","text":"<actual final recognition result>"}
```

Provide every ID in the selected corpus exactly once. Use actual final recognition text from the fictional fixtures and keep audio out of the evaluation files. Run `npm run evaluate -- --speech /path/to/transcriptions.jsonl` for the authored corpus or pass `--independent-speech /path/to/transcriptions.jsonl` for the independent corpus. For any corpus, save reviewed full-corpus results as `speech.jsonl` alongside its fixtures to make the speech table reproducible in CI, then run `npm run evaluate:update`. Speech without a supplied results file is unmeasured.
