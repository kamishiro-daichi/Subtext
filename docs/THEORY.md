# Theory: help that keeps the speaker's meaning and the listener's room

Status: owner's theory, consolidated 2026-11-25 from the first plan (Google Drive, "Subtext plan", 2026-11-19) and the design documents written since. Each section names the document that holds the details. Everything here is stated so that it can be checked: an invariant is enforced by code or a test, a hypothesis has a named test.

## 0. The claim

In one word: a **human harness** (`docs/HUMAN_HARNESS.md`).


A conversation breaks down between two ways of talking, not inside one person. Subtext repairs it from the listener's side without changing what the speaker meant, without taking more of the listener's attention than it gives back, and without judging anyone. It does this on the user's own device, with rules for what must be exact and AI only for phrasing.

## 1. Axioms (from research)

| | Axiom | Source | Consequence |
|---|---|---|---|
| A1 | Breakdowns between communication styles are mutual (the double empathy problem); autistic people pass information to each other as accurately as non-autistic people do, and breakdowns concentrate in mixed pairs. | Milton 2012; Crompton et al. 2020 (`docs/RESEARCH.md`) | Help runs both ways: the other person's words explained to the user, the user's own words ("My words") explained to the other person. No feature describes the user as the problem. |
| A2 | Attention is limited and shared across everything a listener does at once; effort depends on demand, capacity and how much the goal matters. | Kahneman 1973; Pichora-Fuller et al. 2016 (FUEL); Wickens (`docs/HEADROOM.md`) | Help is a load too. It must remove more load than it adds, one focus at a time. |
| A3 | Load splits into intrinsic (the content itself) and extraneous (how it is delivered). | Sweller 1988 (first plan) | Help may remove extraneous load only. The intrinsic part, which is the speaker's intent, is kept exactly. |
| A4 | Intent is carried by a small set of slots: who, what, by when, numbers, names, negation, conditions, corrections. | First plan ("intent preservation check"); `docs/MODEL.md` | These slots are extracted by rules and checked against every restatement. |
| A5 | Some words are vague or shift with context, people differ in what they mean, and listeners adapt to a particular speaker. Autistic adults find it harder to extend familiar words to new senses and prefer explicit, certain communication. | Cognition 2024; Wilson and Bishop 2022; CAPphrase; Cao and Schuster (`docs/CONCEPT.md`, `docs/MODELS_SURVEY.md`) | Vague words get a usual meaning, at most one alternative, and a line to ask; never an invented number. |
| A6 | In conversation people ask for help on only part of what they lose. | `tools/model-sim/press_bias_sim.py` | "Nobody pressed" is weak evidence and has its own likelihood. |
| A7 | Feedback aimed at the self lowers performance in a large share of cases; a grade crowds out the reason beside it. | Kluger and DeNisi 1996; Butler 1988 (`docs/FEEDBACK_SAFETY.md`, `docs/ALGORITHM.md`) | Explain the line and the reason; never score the person. |
| A8 | Imitation without the reason is masking, which is linked to exhaustion and poorer mental health. | Hull et al. 2017 (`docs/CONCEPT.md`) | Give the logic, and always allow the minimum. |
| A9 | Memory has a fast episodic store and a slow consolidated one; saying a thing back improves both the exchange and the memory; memory is organised at event boundaries; offloading helps only when the store is trusted. | McClelland et al. 1995; Boyd et al. 2014; MacLeod et al. 2010; Zacks et al. 2007; Storm and Stone 2015 (`docs/MEMORY.md`) | Two stores; readback lines; memos grouped by topic; pins checked so the user can let go. |
| A10 | An assistant should ask only when the answer is worth more than the cost of asking. | Hadfield-Menell et al. 2016; Nguyen-Hien et al. 2026 (`docs/MODELS_SURVEY.md`) | The line to ask appears only when stakes times miss probability exceed the cost of asking. |
| A11 | Good intentions become action only about half the time, most of the gap comes from people who meant to act, and raising intentions changes behaviour only a little. | Sheeran and Webb 2016; Webb and Sheeran 2006 | Subtext must not depend on the user's motivation (section 2a). |
| A12 | Tying an action to a concrete situation ("if Y happens, I do X") helps reach goals (d = .65 over 94 tests), most for people whose self-regulation gets in the way, provided the goal is wanted. | Gollwitzer and Sheeran 2006 | The app holds the "if" and the user only does the "then". |
| A13 | For ADHD the difficulty is doing what one knows, not knowing it; support works at the point of performance, the time and place where the behaviour is needed. | Barkley's clinical framework, as summarised for practitioners (Sources) | Help appears in the moment it is needed, not as a course to complete. |

## 2. The model

1. **Headroom.** `A = R − s(C) − u − κ(n − 1)`: what is left for looking at the person after the speech load `s(C)`, the user's worry `u` and the cost of running `n` channels at once (`docs/HEADROOM.md`). Help is worth showing only when it raises `A`.
2. **Listener.** For slot `s` of dimension `d`: `P(miss_s) = σ(m + δ_d + λ(x_s − 1) + γB_t)`, learned on the device from presses, "which part?" taps and the exact likelihood of "nobody pressed" (`docs/MODEL.md`).
3. **Help.** The least help level H0–H3 that brings the line's understanding above the target for its stakes (`docs/MODEL.md` section 5). Every level is written ahead, so the live path never waits for a model (`docs/ALGORITHM.md`, Lineage).
4. **Ask.** Suggest the line to ask when `stakes_s · P(miss_s) > c_ask`; otherwise let it pass (A10).
5. **Pin it down.** A vague phrase maps to a usual meaning, at most one alternative, and a line to ask (A5).
6. **Memory.** Episodes (pins with states, among them "Went by fast") live on the device and expire; the twin keeps numbers only; consolidation moves what was learned from episodes into the twin (`docs/MEMORY.md`).
7. **Next plan.** One plan at a time, chosen by Thompson sampling over `V_i = λ_i p_i s_i`, retired when it does not help (`docs/ALGORITHM.md` D).
8. **Governor.** Rest mode, quiet hours and the reflection budget override everything above (`docs/FEEDBACK_SAFETY.md`).

## 2a. Help that does not run on willpower

Subtext is for people who are already trying (A11). Five rules follow:

1. **Help at the point of performance** (A13). Turning words, figures and tasks are pinned while the talk goes on, not taught beforehand.
2. **The app holds the "if"** (A12). Hearing a negation, a condition, a time or an instruction is the trigger, and pinning it is automatic; the user's part is one tap or none.
3. **Recall happens where the listening happened.** One recall at the end of a session, not a separate study session (proposed, `docs/MODELS.md` section 5).
4. **Nothing to set up or keep up.** No account, no setup, no cost, everything on the device. Nothing to maintain means nothing to fall behind on.
5. **Bad days are not failures** (A7, I2). No score, streak or count of misses; rest mode asks for less after three of the last five sessions were marked hard or tired.

## 3. Invariants (each enforced by code and a test)

| | Invariant | Enforced by |
|---|---|---|
| I1 | A restatement keeps every intent slot of the original (numbers, dates, negation, conditions, names). A failed check keeps the original. | Rules and the intent check (`src/intent/`), AGENTS rule 10 |
| I2 | No score, grade, percentage, level, streak, trend or count of misses about the user. | AGENTS rule 19; a test that scans user-facing strings |
| I3 | Nothing is inferred about the other person: no origin, dialect, group, emotion or profile. | AGENTS rule 12 |
| I4 | Help never adds pressure: a restatement that adds urgency or threat words is discarded. | First plan; rule check on restatements |
| I5 | One focus at a time: at most one glance item asks for attention, at most one suggestion per memo. | `docs/HEADROOM.md`, `docs/FEEDBACK_SAFETY.md` |
| I6 | Other people's words never leave the device; translation and speech stay on the device. | AGENTS rules 1, 3, 18 |
| I7 | The model never writes memory and never speaks for the user. | AGENTS rules 10, 17 |
| I8 | A vague-word entry never contains an invented number; any number comes from cited survey data and is shown as a range in words. | Unit test on the phrase table |

## 4. Hypotheses and their tests

| | Hypothesis | Test |
|---|---|---|
| H1 | Press-aware estimation removes the ability overestimate of naive estimation. | Done: bias 0.06 to 0.18 against 1.2 log-odds (`tools/model-sim/press_bias_sim.py`) |
| H2 | The ask rule suggests far fewer lines than suggesting on every likely miss, while still covering most high-stakes misses. | `tools/persona-sim/` (simulated listeners over scripted conversations) |
| H3 | "Went by fast" marks the scripted overload moments of the practice conversation and no calm line. | Unit test on the practice script |
| H4 | The intent check rejects every restatement in the evaluation set that changes a slot. | `npm run evaluate` with mutated restatements |
| H6 | People clear listening load at different speeds, and the model should learn each person's speed. | `tools/persona-sim/speed_sim.py` (2026-11-25): speed matters (prediction error 0.074 for fast and 0.135 for slow listeners with one fixed clearing time), but presses alone barely identify it (weight on the true speed 0.49 for slow listeners, about the prior for others; error falls only to 0.128). A stronger signal is needed first: practice rounds at two speech rates. Not built in this version. |
| H5 | People who see the reason choose the minimum at least sometimes; the product never pushes past it. | Not testable before a field study; the interface always offers the minimum (design review) |

## 5. Two markets, one engine

The engine is shared. What differs is content and defaults, kept in market packs (`docs/BRANCHES.md`).

| | English market (`en` branch, the hackathon submission) | Japanese market (`ja` branch) |
|---|---|---|
| Default language | English | Japanese |
| Vague words | "soon", "a bit", "probably", "I'll see if I can make it"; probability words from CAPphrase | 「なるはや」「適宜」「前向きに検討します」「行けたら行く」 |
| Function labels | Hedges, indirect requests, small talk ("How's it going?") | 社交辞令, 遠回しな断り, 曖昧な依頼 |
| Regional | US English everyday expressions | 方言の言い回し (explained as expressions, never as people) |
| Readback | "Just to confirm: the report, by Friday?" | 「確認です。報告書は金曜まで、で合っていますか？」 |
| Basis | Research cited in English-language studies | The same axioms; Japanese examples written and checked by Japanese speakers |

## 6. Limits

- It does not replace AAC for people for whom speaking itself is hard (first plan).
- It is not a tool for crisis or treatment, and it makes no medical claim (`docs/SELFCARE.md`).
- It narrows only the gap at the moment of doing. It does not replace diagnosis, accommodations at school or work, or help with a person's home situation.
- AI makes mistakes: meanings are candidates, always paired with a line to check.
- A large gap in language ability is not closed by restatement alone.
- It is never used to evaluate, hire or monitor people (`docs/RESPONSIBLE_USE.md`).

## Sources

Sheeran, P., and Webb, T. L. (2016). The intention-behavior gap. Social and Personality Psychology Compass 10(9). https://doi.org/10.1111/spc3.12265 ; Webb, T. L., and Sheeran, P. (2006). Does changing behavioral intentions engender behavior change? Psychological Bulletin 132(2). https://doi.org/10.1037/0033-2909.132.2.249 ; the 53% figure is Sheeran 2002 as summarised by the US National Cancer Institute, https://cancercontrol.cancer.gov/brp/research/constructs/implementation-intentions ; Gollwitzer, P. M., and Sheeran, P. (2006). Implementation intentions and goal achievement: a meta-analysis of effects and processes. Advances in Experimental Social Psychology 38. https://doi.org/10.1016/S0065-2601(06)38002-1 (read as abstract only) ; point of performance: Society for the Advancement of Psychotherapy, "Therapy for youth with ADHD", https://societyforpsychotherapy.org/therapy-for-youth-with-adhd/ , and CHADD, "ADHD and classroom performance" (2026), https://chadd.org/wp-content/uploads/2026/09/ADHD-and-Classroom-Performance-Reflection.pdf .

The detailed source lists are in the linked documents. Key additions from the first plan: Milton, D. (2012). On the ontological status of autism: the "double empathy problem". Disability & Society 27(6); Sweller, J. (1988). Cognitive load during problem solving. Cognitive Science 12(2); ISO 24495-1:2023, Plain language; W3C, Making Content Usable for People with Cognitive and Learning Disabilities (COGA), https://www.w3.org/TR/coga-usable/
