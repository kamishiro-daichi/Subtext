# Models: what a listener loses, and what the keep list protects

Scope. This file models listening and recall: where speech drops out for a listener, and which items Subtext should pin. It also gives the practice staircase. It deliberately contains no model of another person's beliefs or feelings and no way to steer them; those can be written down, and that is the reason they are not here (AGENTS rules 12 and 17, `docs/RESPONSIBLE_USE.md`).

Status. Section 1 states what published papers show, read in full. Sections 2 and 3 are our hypotheses built on them. None of the hypotheses has been tested.

## 1. Building blocks from the literature

### 1.1 Memory makes old words noisy

Lossy-context surprisal holds that the difficulty of a word is its surprisal given a lossy memory of the context, averaged over the memory states the context can produce ([Futrell 2020](https://doi.org/10.1111/cogs.12814)):

```
D(w_i | c) ∝ E_{r ~ M(c)} [ −log p(w_i | r) ]                         (Futrell eq. 3)
```

With erasure noise, where a word d positions back is erased with probability e_d that grows with d, erasing a variable scales its pointwise mutual information by (1 − e), and the cost becomes approximately

```
D(w_i) ≈ h(w_i) − Σ_j (1 − e_{i−j}) · pmi(w_i ; w_j)                   (eq. 11)
excess over plain surprisal ≈ Σ_j e_{i−j} · pmi(w_i ; w_j)              (eq. 12)
```

So difficulty rises when words that predict each other are far apart. The authors say the approximation holds only when context words contribute independently, that their noise models are deliberately simple, and that a noise rate depending on the word could model salience. The model assumes the current word is heard perfectly.

### 1.2 Speech carries about 39 bits per second

Across 17 languages read aloud, information rate = speech rate × information density averaged 39.15 bits/s (SD 5.10), with speech rate 6.63 syllables/s (SD 1.15, speakers from 4.3 to 9.1) and density estimated as syllable conditional entropy from written corpora ([Coupé 2019](https://doi.org/10.1126/sciadv.aaw2594)). Rate and density traded off (r = −0.71), and the speaker, not the language, was the largest source of variation in information rate. The data are read speech and measure production; the authors say perception is addressed only implicitly. They cite other work estimating an auditory channel capacity near 9 syllables/s.

### 1.3 Listeners spend effort where prediction fails

In EEG with 56 adults (28 native English, 28 native Spanish) attending one of two talkers, neural tracking of the target's acoustics was stronger for words that were less predictable (GPT-4 estimates) or less frequent, and non-native listeners separated target from distractor less well ([Iverson 2024](https://doi.org/10.1523/ENEURO.0507-23.2024)). The authors read this as listening harder to the sound when the lexicon needs it.

### 1.4 A recognizer's doubt tracks how hard speech is to hear

Ensemble confidence and entropy of speech recognizers predicted listener intelligibility without a clean reference ([Tu 2022](https://doi.org/10.21437/interspeech.2022-10408)). For hearing-impaired listeners in the first Clarity Prediction Challenge, correlation rose from 0.62 (baseline) to 0.77. But it held only when the recognizers were fine-tuned on similar noisy speech; an ensemble trained on clean speech alone reached 0.52 on the noisy test.

### 1.5 Meaning-weighted errors, and why embeddings miss negation

A semantic error rate replaces edit distance with sentence similarity: SemErr(R, H) = (1 − cos(R, H)) · |R|, summed and divided by reference words; in its example, dropping a negation doubles the penalty relative to word error rate ([Tawara 2026](https://arxiv.org/abs/2603.22709)). Semantic distance is the cosine distance of sentence embeddings ([Kim 2021](https://doi.org/10.21437/interspeech.2021-1929)). Yet embedding similarity is a poor detector of the errors that matter. Against clinicians' ratings of ASR errors, the best metric reached Kendall's τ of about 0.42 (an entailment model) and none was reliable ([Ellis 2025](https://arxiv.org/abs/2511.16544)). Against five annotators, BERTScore found consequential errors with F1 0.33, while a rubric judged by a large model reached 0.84 ([Gu 2026](https://arxiv.org/abs/2610.27820)). Kim 2021 also shows a case where the hypothesis that contradicts the reference is not the one with the larger distance.

### 1.6 Protect costly errors, not all errors

Goal-oriented semantic communication proposes minimizing the average cost of errors instead of their average rate, giving errors with severe consequences larger code distances ([Li 2024](https://doi.org/10.1109/mwc.014.2300492)). This is a vision paper: the coding idea has no equation or test, and its one simulation is a toy. We use it as an analogy only.

### 1.7 Read and set aside

A "human memory model" for intelligibility prediction turned out to be a learned exemplar module without decay that did not improve on the main model ([Mogridge 2024](https://doi.org/10.1109/ICASSP48485.2024.10447597)). A model of multi-turn pragmatic reasoning with explicit beliefs about the partner exists ([Estienne 2025](https://doi.org/10.18653/v1/2025.emnlp-main.1145)); it is excluded from this file by the scope above.

## 2. Hypotheses: the listener and the keep list

**H1. A pin is protection from erasure.** If the listener can look at a pinned word j, its effective erasure becomes e'_d = e_d (1 − ρ_j), where ρ_j is the chance the pin is used when needed. By eq. 12 the difficulty saved at a later word i is

```
ΔD_i = ρ_j · e_{i−j} · pmi(w_i ; w_j)
V_proc(j) = ρ_j · Σ_{i>j} e_{i−j} · pmi(w_i ; w_j)
```

A pin is worth most for a word that later words depend on and that sits far back. This is Futrell's word-dependent noise rate, set by an external record instead of salience.

**H2. Meaning cost from contradiction, not similarity.** The cost of losing item j is C(j) = P(contradiction | original sentence, sentence with j removed), computed offline by an entailment model, because §1.5 shows cosine similarity misses negation. The value of an item at the time it is needed, T after hearing, is

```
V(j) = e_T(j) · C(j) · (1 − R(j))
```

with R the chance of recovering it another way (rewinding a video). For negation, e_T is small after minutes and near chance after a week (`docs/LITERATURE.md`, Maciuszek 2019), so V grows with the delay before use.

**H3. Listeners differ in erasure rate and in input noise.** Lower working memory or an added load steepens e_d (consistent with `docs/LITERATURE.md`). Distance, noise or hearing loss add noise to the current word itself, which eq. 3 assumes away. Extension: the heard signal x_i is a noisy copy of w_i, and the listener infers w_i in proportion to p(x_i | w_i) · p(w_i | r). Short words with low prior probability lose most, and "not" is often both. By §1.3, the listener then spends more effort on the sound.

**H4. Overload is rate above capacity.** When a speaker's information rate exceeds the listener's processing rate, the surplus is lost. Speakers vary most (§1.2), so a fast talker can overload a listener who follows others. The listener's rate is not measured by any paper here. The keep list is a lossy compressor: from the stream it keeps the K items with the highest V, K ≈ 4 (working-memory span, `docs/LITERATURE.md`). Speech rate can be estimated on the device from words per second of recognized text.

**H5. Recognizer confidence as a local difficulty signal.** The browser's recognizer confidence could mark stretches worth checking. §1.4 predicts a weak signal, because that recognizer is not tuned to the user's room. It describes the audio, never the person (rule 19).

**H6. Listening effort enters the attention budget.** Combining H1 and H3:

```
L(t) ∝ D(w_t) · (1 − P_heard(t))
A = max(0, W − S − U − L)
```

W is the day's room, S self-focus, U the load of an unfamiliar topic, and A what is left for the other person. Pins lower L by lowering D; they do nothing for W, S or U.

## 3. Practice staircase

The practice meeting raises one load at a time (speech rate, a competing voice, an unfamiliar topic) and lowers it after a miss, moving on the user's own taps ("got it" or "missed it"). It shows no score, level or trend (rule 19). A staircase that steps up after success and down after failure converges near a fixed success rate; the rate for a given rule is a standard psychophysics result that we have not checked against the source.

## 4. Predictions that could prove this wrong

1. Pinned negations are recalled better a day or a week later, with little difference at five minutes (H2).
2. The benefit grows with the distance between a pinned word and the later words that depend on it (H1).
3. The benefit grows with speaker rate and background noise (H3, H4).
4. Ranking items by V beats the current fixed order on delayed recall (H1, H2).
5. Recognizer confidence correlates only weakly with listeners' errors on the same stretches (H5).

## 5. Memory budget: the brain as the store

Goal: keep what a listener would lose without filling the device, by moving kept items into the listener's own memory and then letting the device forget them. Nothing in this section is built. Storing any item past the screen conflicts with AGENTS rule 20 and needs an owner decision first (5.5).

### 5.1 Bytes are not the constraint

Rough sizes per hour of listening, with stated assumptions (150 words per minute, 6 bytes per word, 2 kept items per minute at 80 bytes each with scheduling state):

| What is kept | Per hour | Per year at 2 h a day |
|---|---|---|
| Linguistic information at 39 bits/s (§1.2) | 17.6 KB | 13 MB |
| Full transcript | 54 KB | 39 MB |
| Keep list, never deleted | 9.6 KB | 7.0 MB |
| Keep list, capped at 200 items | 16 KB in total | 16 KB in total |
| Speech audio at 24 kbit/s | 10.8 MB | 7.9 GB |
| Raw audio, 16 kHz 16-bit | 115 MB | 84 GB |

Gigabytes and terabytes come only from audio or video, which rule 4 already forbids. Even a full transcript is tens of megabytes a year. The binding constraints are elsewhere: other people's words are private (rule 20), and the listener's review time is scarce. The design below spends the second carefully and keeps the first intact.

### 5.2 Offloading helps now and costs later, unless the goal is to remember

Offloading to a device improves the task at hand and weakens memory for what was offloaded: in three experiments with 172 participants each, making offloading costlier reduced it, lowered immediate performance and improved memory on a surprise test; participants forced to offload but told of the later test almost fully made up the loss ([Grinschgl 2021](https://doi.org/10.1177/17470218211008060)). People offload selectively: they saved the hardest word pairs and used them when their confidence was low ([Hu 2019](https://doi.org/10.1016/j.cognition.2019.104012)). Offloading high-value intentions lowered internal memory for them (dz = 0.48) and raised it for the items kept in mind (dz = 0.21), in a preregistered online study of 104 people ([Dupont 2021](https://doi.org/10.31234/osf.io/wq7rs), preprint; we read a revised manuscript).

Consequence for Subtext: during the talk, pins should be an offload, freeing working memory for the live speech. After the talk, if an item is to be remembered, the listener needs an explicit goal and a retrieval, or the pin will have replaced the memory.

### 5.3 When to review

Over 1,354 online learners, the best gap before one review grew with the time until the test: about 3, 8, 12 and 27 days for tests 7, 35, 70 and 350 days away, roughly 43%, 23%, 17% and 8% of the delay ([Cepeda 2008](https://doi.org/10.1111/j.1467-9280.2008.02209.x)). The optimal gap improved recall by 64% over no gap, and gaps that were too short cost much more than gaps that were too long. Material was trivia facts, not speech.

For an item needed in about a week, one review after one to three days is the evidence-based choice, and that is also when negations start to be lost (`docs/LITERATURE.md`, Maciuszek 2019).

### 5.4 A small model of each item's memory

Half-life regression predicts recall as p = 2^(−Δ/h), with half-life h = 2^(Θ·x) learned from features x such as how often an item was recalled or missed ([Settles 2016](https://doi.org/10.18653/v1/P16-1174)). On 12.9 million Duolingo traces it cut mean absolute error by about 45% against the Leitner box system. Per-word features overfit and the deployed version dropped them. Newer models are more accurate but larger: FSRS-7 has 34 weights, and a 7-parameter model came within about 1% of its log loss on 10,000 Anki review logs ([arXiv 2610.10548](https://arxiv.org/abs/2610.10548)).

For a phone, a model with a handful of parameters per item kind (not per word, not per person) is enough: it needs a few bytes of state per item and a few multiplications per day.

### 5.5 The store, as a hypothesis

```
During the talk     offload: pin the K highest-V items (H1, H2); no storage past the screen
After the talk      transfer: one recall with the answer shown on the second tap, with the stated goal "this comes back in a few days"
Store (opt-in)      per item: kind, a short cue, the user's own answer check, HLR state (≈ 80 bytes); hard cap 200 items, 30-day expiry
Review              at most B items a day, chosen by V(j) × (gain in predicted recall at the horizon); gap from Cepeda 2008
Release             delete the item when predicted unaided recall at the horizon ≥ target, after its last review, or at expiry
```

The device holds at most tens of kilobytes, runs no background job and downloads no model. Recall is never shown as a score (rule 19).

Owner decision needed, because rule 20 says nothing from an interpreted conversation is stored:

1. Keep nothing (today). Transfer happens only once, at the end of the session.
2. The user exports the list as a file the app does not keep.
3. Opt-in review store for watch mode only (public videos and lectures), with the cap, expiry and delete-all of rule 4, and never for conversations with other people. This needs rule 20 amended.

### 5.6 Predictions

6. A single recall at the end of a talk plus one review after one to three days beats an unlimited stored list on unaided recall a week later.
7. Pins without a later recall lower unaided memory for the pinned items relative to no pins, while raising it for unpinned items (5.2).
8. Predicted recall from the item-kind model is calibrated on our own review logs within a few percentage points.

Coverage: Futrell 2020, Coupé 2019 and Iverson 2024 were read as full text; Grinschgl 2021 and Hu 2019 were read as full text from PubMed Central; the others came as an automatic account of their full text, so check an exact number against the paper before reuse. The decibel, articulation-index and psychometric formulas mentioned in conversation, and the staircase convergence rate, were not checked against sources and are left out.
