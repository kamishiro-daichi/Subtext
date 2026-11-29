# The listener model: help that fades, and success that counts

Status: 2026-11-22. This replaces the counting rules in `docs/TWIN.md` "Estimates" and gives the twin, the help shown in the ledger and the record of successes one mathematical basis. `docs/TWIN.md` keeps what the twin may store and where it may go; this file says how it thinks.

## 1. The problem, stated precisely

A listener fails to understand a line for three different reasons, and only the first is about words:

1. **Load.** The line demands more than the listener can process: unknown words, figures, a condition, a correction, many names, speed.
2. **Overflow.** Load from the last seconds has not cleared yet. A line that is easy on its own is lost because the previous three were dense. This is "it goes in one ear and out the other": the words are heard, the meaning has no room.
3. **No repair.** The listener noticed they lost it but could not ask. Most people can repair a misunderstanding in one sentence; many do not, because asking costs face and effort.

Studying vocabulary addresses only part of 1. Subtext addresses all three in the moment, and records the moments the person succeeded, so that confidence comes from real conversations rather than drills.

## 2. Loads

Every line is split by the rules into **slots** (the parts a pin already has). Each slot has a dimension and a load `x ≥ 0`:

| Dimension | Slots | Load |
|---|---|---|
| Words | dictionary terms, indirect phrases | per term: probability it is new to this listener (word state, or the word-level rule); indirect phrase 1 |
| Figures | numbers, dates, clock times | 1 per value; 0.5 extra when two values of the same kind are in one line. A clock time ("at six", "7 p.m.", "seven thirty") is one time value, never a Number pin |
| Logic | condition, "not", "unless", "only if" | 1 per scope; 0.5 extra when nested |
| Changes | a corrected value | 1 per correction; 0.5 extra when the correction is split across sentences |
| Pace | names, length, speed | 0.5 per name after the first; `max(0, words − 15) / 15`; `max(0, words/second − 2.5)` when timing is known |

Loads come from rules, are deterministic, and can be shown to the user ("this line had a correction and two figures").

## 3. The listener

For slot `s` of dimension `d(s)` heard at time `t`:

```
P(miss_s) = σ( m + δ_d(s) + λ·(x_s − 1) + γ·B_t )
B_t = B_{t'}·exp(−(t − t')/T) + 0.5 · Σ_{slots of the previous line} x      (backlog, T = 20 s)
```

- `m`: the listener's overall tendency to miss, as log-odds.
- `δ_d`: how much more or less this listener misses in dimension `d` than their own average. These five numbers are the twin.
- `λ = 0.8`, `γ = 0.3`, `T = 20 s`: fixed, documented constants (the load slope, the overflow slope, the time for load to clear). They are the same for everyone in this version.
- A line is understood when no key slot is missed: `P(understand) = Π_s (1 − P(miss_s))`.

Only `m` and the five `δ_d` are learned. Six numbers per person can be estimated from a few hundred lines; a richer model cannot, and section 9 shows how slowly even these six settle.

## 4. Learning from what the person already does

The posterior over `(m, δ_1 … δ_5)` is Gaussian with a diagonal covariance, updated online with one Newton (Laplace) step per observation. Priors: `m ~ N(logit 0.1, 1²)`, `δ_d ~ N(0, 0.6²)` (v6.1: the earlier `logit 0.2` made a new user look as if they needed help on almost every line); setup answers ("I often lose track of numbers") shift a prior mean by +0.4.

| Observation | Likelihood | Weight |
|---|---|---|
| Practice question answered; each wrong option names its failure (`kept_old_value` → Changes, `other_figure` → Figures, `other_condition` → Logic, `other_item` → Words, `took_literally` → Words) | direct label on that slot; a right answer is a "not missed" label on the target slot | 1.0 |
| "What was that?", then the user taps the part they lost ("which part?") | direct label: that slot missed | 0.8 |
| "What was that?" with no part tapped | each slot of the lines that ended in the previous 15 s, missed with responsibility `r_s = P(miss_s) / Σ P(miss)` | 0.6 in total |
| A line passes and nobody presses (15 s after it ended, no press) | per slot, `P(no press) = 1 − π·P(miss)`, with `π = 0.6` the chance a person presses when they lost something | exact likelihood, not a guessed weight |
| Asked back with a repair phrase | that slot missed | 0.8 |

The "which part?" tap is the key design decision. It is also the help the user wanted: tapping the date shows the date explained. So asking for help is the measurement, and nobody answers a quiz to train the twin.

**Update step.** For an observation on slot `s` with log-likelihood `ℓ(z)`, `z = m + δ_d + λ(x − 1) + γB`: with `f` the indicator of `m` and `δ_d`, first `q ← q − ℓ''(z)·f²`, then `μ ← μ + ℓ'(z)·f / q` (new precision). `ℓ` is `y·log p + (1 − y)·log(1 − p)` times the weight for direct labels, and `log(1 − π·p)` for "nobody pressed", with `p = σ(z)` the miss probability. The reference implementation is `tools/model-sim/listener_model_sim.py`.

**Change over time.** People improve. Before each conversation the variance of `m` and of every `δ_d` grows by `0.02` per day since the last one, so recent evidence counts more and an old weakness can fade.

## 5. Help that is just enough

Help levels add to the ledger row, never replace it:

| Level | What the user sees | Load removed per slot |
|---|---|---|
| H0 | the row | 0 |
| H1 | the reason line ("Easy to lose: correction") draws attention | 0 (attention only) |
| H2 | glosses for new words and indirect phrases ("usually means") | Words slots 70 %, every other slot 29 % |
| H3 | a plain restatement under the row (rules, or Gemini Nano on the device) | every slot 75 % |

The reason line names the slot with the highest `P(miss)`: its dimension in words ("correction", "figure", "condition"), or the term itself for a Words slot. It reads "Watch: …" by default, and "Easy to lose: …" only when that dimension has an early guess or a firm statement (§9). A restatement that says the same as the original after normalisation is not shown. For a line whose only hard part is an indirect phrase, the restatement is "Probably means: {gloss}". A line with no pin but with a new word or an indirect phrase becomes a row of kind "Words" whenever its level is H2 or above, so the gloss can be seen. These reductions are constants of this version; the owner pilot may tune them.

For each new row the twin chooses, **per slot**, the smallest level that brings that slot to the target, and the row gets the largest of these (v6.1: a whole-line target made multi-part lines look hard for everyone):

```
a_s = min { a : 1 − P(miss_s | a) ≥ τ(u) },   a* = max_s a_s,   τ(u) = τ_user + (0.86 − τ_user) · stakes(u)
```

If no level reaches the target for a slot, that slot takes H3.

- `stakes(u)`: 1 for a question to the user or a request to the user with a date; 0.6 for figures or dates in a request; 0.3 otherwise. `τ_user` is the user's "Help" setting: Less 0.72, Normal 0.76 (default), More 0.84.
- Predictions use the posterior's uncertainty (`σ(z / √(1 + π·v/8))`), so an unsure twin helps more, and help fades only when evidence says it is not needed.
- **Calibration targets** (tests must hold them on the 48 practice lines, with posterior-predictive probabilities): for a new user at the prior, at most 30 % of rows get a level above H1 and at most 10 % get H3; for the Alex persona, more rows get H2 than for Mika; for a user whose `δ` are all −0.5 with small variance, at most 10 % of rows get any help. Calibration on 2026-11-22 used the 48 lines independently with their actual stakes and word levels, at B = 0 without audio timing. The initial targets (0.8 / 0.85 / 0.9 and a 0.93 cap) gave the prior H3 on 38 lines. The fitted targets are 0.72 / 0.76 / 0.84 and a 0.86 cap. After expanding the phrase dictionary in v7, the H2 reduction for non-word slots was adjusted from 20 % to 29 % to keep the calibration targets on the same 48 lines. The Words and H3 reductions are unchanged. H1 is an attention cue requested by the listener. A continuous spoken run also includes the measured pace and overflow.
- A **repair phrase** is offered after "I lost this", or without a tap only when the posterior-mean probability (no uncertainty inflation) of understanding the row at H3 is below 0.6 and `stakes(u) ≥ 0.6`. It is built from the slot that is most likely lost:

| Slot | Phrase |
|---|---|
| corrected figure | "Sorry, was that {new} or {old}?" |
| date | "Sorry, by when was that?" |
| figure | "Could you say the number again?" |
| condition | "Just to check: only if {condition}?" |
| new word | "Sorry, what does '{term}' mean here?" |
| name | "Sorry, who will do that?" |

The user says it in their own voice. Subtext never speaks for them.

**Which kind of repair.** Conversation research finds three kinds of repair initiator, from least to most specific: an open request ("Sorry?"), a restricted request about one part ("Who will do that?"), and a restricted offer that proposes a candidate to confirm ("You mean seven thirty?"). People prefer the most specific kind possible, because it leaves the other speaker less to work out (`docs/RESEARCH.md` §5). Subtext follows the same principle with what it actually has:

1. **Restricted offer** when there is a candidate: a value seen in the line (the corrected figure, a date, a condition) or a dictionary gloss for a phrase ("So you might not make it?" for "I'll see if I can make it").
2. **Restricted request** when the slot type is known but no value is trustworthy (a figure or name the recognizer did not catch with confidence).
3. **Open request** when recognition produced nothing usable, for example an unfamiliar accent or dialect: "Sorry, could you say that another way?"

Offers and requests come from fixed templates per slot type and language; a phrase offer uses the dictionary's offer text, written by us, never generated. The kind chosen and whether "Got it" followed are stored as counts only.

## 6. Success that counts

A success is a key moment the person handled, recorded only from clear signals: in practice, a question answered right or a line addressed to them answered (out loud or by a reply); in a real conversation, a question to them acknowledged with "Got it" and no "I lost this" within 30 s, a repair confirmed with "I asked, and got it", or a word that was new or learning met again and passed without being opened. Absence of a press alone never creates a success. Its value:

```
share you carried   e = 1 − (P(u | a*) − P(u | H0)) / (1 − P(u | H0))      (0 … 1)
how unlikely it was  s = −log₂ P(u | a*)                                    (bits)
value                v = e · s
```

A repair counts as a success with `a* = H0` and `e = 0.8`. Examples from the model: understanding a corrected budget figure that was predicted at 0.39 is worth about 1.1 bits; an easy condition predicted at 0.82 is worth about 0.2 bits. Hard-won moments count about five times more than easy ones, and moments carried by Subtext count less than moments carried by the person.

Why this measure: confidence grows most from succeeding at something that felt hard, by one's own effort. `s` measures "felt hard" against the person's own model, not against other people; `e` measures "by one's own effort". No score is compared with anyone.

## 7. Growth without study

- **Fading help.** For a fixed reference set (the practice lines), the number of lines that would get help above H1 today versus a snapshot, both computed with posterior **means** (no uncertainty inflation, `B = 0`), so that shrinking uncertainty is never shown as growth. A comparison is shown only against a snapshot at least 7 days old; before that: "Come back after a week of conversations to see what changed." "You needed help on 9 of these lines in November; now on 5." Growth statements per axis appear only when the change in `r_g` exceeds one posterior standard deviation.
- **Comfort zone.** The set of loads the person understands without help at a calm pace: `{ x ≥ 0 : P(understand | H0, B = 0) ≥ τ_user }`. Shown in three axes g ∈ {Words; Logic and Changes; Figures and Pace}. For each axis, `δ_g` is the mean of its dimensions' `δ`, and the intercept is `r_g = max(0.1, 1 + (logit(1 − τ_user) − m − δ_g)/λ)`; the solid is the simplex with intercepts `r_g`. A moment's position is the sum of its slot loads on each axis. Eight samples of `(m, δ)` from the posterior give eight faint outlines, so uncertainty is visible as a soft edge that sharpens with evidence. Past moments are dots: inside the solid if handled alone, outside if handled with help or by asking. Older outlines stay as dotted lines, so growth is visible as the solid swallowing dots that used to sit outside it.
- **This conversation and you.** For a record: the share of its lines that fell outside the comfort zone and the success value earned. This describes the conversation, never the other speakers.

## 8. Memories

The memory of a conversation is its top moments by value, each as a short description built from slot types ("Answered a question asked of you", "Caught a corrected date", "Asked back about a figure, and got it"), plus the user's optional one-line note. No words of other people, no names of other people (practice characters are fictional and may be named). Over time these form the personal record of conversations that went well, ordered by date, never by streak.

## 9. What the numbers say, and what that means for the product

Simulation rerun on 2026-11-22 after changing the estimator prior (`tools/model-sim/`, 400 simulated listeners per case, with the same simulated population): a listener who misses corrections four times as often and figures about twice as often as their own average, compared with an average listener, using the current practice script and meeting-length sessions of 30 lines.

| After | Early guess: corrections / figures | False early guess, average listener | Firm statement: corrections / figures | False firm statement |
|---|---|---|---|---|
| one practice | 15 % / 24 % | up to 13 % | 1 % / 2 % | 0 % |
| practice + 3 meetings | 67 % / 41 % | up to 20 % | 22 % / 7 % | up to 2 % |
| practice + 10 meetings | 97 % / 62 % | up to 22 % | 63 % / 10 % | up to 1 % |

With the contrast `c_d = δ_d − mean_{j≠d} δ_j` and its standard deviation `√(v_d + mean_{j≠d} v_j / 4)`: "early guess" means `P(c_d > 0) ≥ 0.8` and at least one miss was observed in `d`; "firm" means `P(c_d > 0.4) ≥ 0.8` and at least three misses. A strength ("you follow conditions well") is the mirror image with `c_d < 0`, firm only. In the earlier comparison runs, the "which part?" tap roughly doubled the practice's detection of the figures weakness (24 % → 49 %).

Consequences, all deliberate:

1. **Three minutes cannot know a person.** Binary "got it / lost it" signals carry too little information. Any tool that announces your "communication type" after a short quiz is overclaiming. After a practice, Subtext shows what happened ("You missed both corrected figures") and a starting point drawn with wide, soft edges, and says it will sharpen in real conversations.
2. **Early guesses are tentative by design.** They are labelled, explained with their evidence, and removable with "Not me". Only firm statements change the wording to "you often".
3. **Help under uncertainty errs towards helping.** The cost of an unneeded gloss is small; the cost of a missed date addressed to you is not.

## 10. Demo personas

Alex and Mika are fixed, fictional parameter sets with variance 0.1² that never learn: Alex `δ_words = +1.0`, `δ_logic = +0.6`, word level 1; Mika `δ_figures = +0.8`, `δ_changes = +1.0`, word level 3; both `m = logit 0.2`, other `δ = 0`. "Listening as" swaps the parameters used for help and reasons; the user's own model is untouched.

## 11. Where AI is and is not used

The model is arithmetic on six numbers and runs on every device. Gemini Nano is called only when the policy chooses H3 for a row, through the guarded on-device path; the cloud is used for practice lines only, after consent (`docs/PRACTICE.md`). The twin therefore decides not only where AI runs but whether this person needs AI for this line at all.

## 12. Not modelled

Emotion, hearing, attention, intelligence, diagnosis, anything about other speakers. `δ_d` describes how a person did on lines of a kind in this app, not who they are.
