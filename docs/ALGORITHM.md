# Algorithm: bridge, fade, one thing next

Status: 2026-11-25. The algorithm stack Subtext adopts for its long-term goal: people who move to another country, or work in another language, can join conversations there gently: keeping their own culture, learning the host's, and needing less help over time. Everything runs on the device; AI only phrases and translates (`docs/MODEL.md` §11).

## Objective

Maximise repaired understanding in the user's real conversations per unit of load, subject to: one focus at a time (`docs/HEADROOM.md`), never scoring the person (AGENTS rule 19), keeping both cultural frames (section C), and privacy (AGENTS rules 1, 15). What is kept between conversations, and for how long, is in `docs/MEMORY.md`.

## Starting point and tuning: measured, used, never shown

The user starts by picking what is hard for them, in plain words and without a diagnosis: "Words that shift with context", "Fast speech", "Long sentences", "I freeze when I miss something", "Small talk". The picks set the starting parameters of A, B and D, can be changed at any time, and stay on the device. After that, tuning comes from the task: which slots were missed, which help level was enough, which plans helped. These numbers exist inside the model to choose the next help; none of them is shown as a score, level or trend (AGENTS rule 19).

## A. How much help now: the listener model

Unchanged (`docs/MODEL.md`): per-slot miss probability from load, overflow and the user's parameters; the least help that reaches the target.

## B. Which phrases still need a gloss: phrase memory with half-lives

Each phrase or cue the user meets in a real conversation gets a memory estimate in the form of half-life regression, `p_know = 2^(−Δ/h)` with `h = 2^(θ·x)`, where `Δ` is the time since the phrase was last met [1]. Features `x`: times met, times "What was that?" was pressed on it, times it passed without a press after being explained, the phrase's difficulty, and whether it has a home-culture equivalent (section C). Evidence comes from real encounters, never quizzes: a press is a miss; a pass without a press is weak evidence of knowing, weighted with the exact "nobody pressed" likelihood the listener model already uses. A gloss appears while `p_know` is below the help target for that stakes level and fades as `h` grows. The weights `θ` start from fixed priors; they are fitted only on the device.

Explicit, computer-assisted explanation of pragmatic meaning is supported by research: a meta-analysis of 39 studies found computer-assisted instruction more effective than face-to-face and instruction more effective for comprehension than production [2]. Subtext explains at the moment of need and for comprehension, the strongest case.

## C. Bridge: explain the new frame through the home frame

Every phrase entry has a pragmatic function (soft refusal, indirect criticism, polite deferral, request-as-question, …) and, per language pair, a home equivalent written by contributors from both cultures. The explanation leads with the equivalent: "I'll see if I can make it." is like 「行けたら行く」: probably not. The same table works in the other direction: when the user's own habit would land differently in the host culture (a Japanese "maybe" heard as a real maybe), Subtext can show how it lands, so neither side has to guess.

The same table covers three kinds of pair: home culture and host culture, a region's expressions and the standard language, and the user's own words ("My words") and common phrasing. In every case Subtext explains the expression, never the person.

This keeps both frames instead of replacing one, the "integration" strategy of acculturation research. Biculturalism is positively related to adjustment, more strongly than orientation to either culture alone [3][4]; the size and robustness of that effect are debated [5], so Subtext treats it as a design direction, not a promise.

## D. One thing next: choosing the plan to automate

For each cue `i` met in real conversations:

- encounter rate `λ_i` from the user's own conversations (Gamma–Poisson posterior)
- miss probability `p_i` from A or B
- stakes `s_i` from the slot type (`docs/MODEL.md`)

The value of making cue `i` automatic is the expected weighted misses it would remove per week, `V_i = λ_i · p_i · s_i`. When no plan is active, Subtext samples each `V_i` from its posterior (Thompson sampling) and offers the plan for the largest sample, so uncertain but possibly common cues get tried. Only one plan is active at a time. A plan becomes automatic after three live uses and its card disappears; a plan that did not help twice is retired (rule 19) and the next variant for the same cue is offered, chosen by a Beta–Bernoulli bandit over that cue's variants.

## F. Outside view: how a line may read, and why

Self-tuning alone can drift toward what feels comfortable. So for the user's own words only (a line they plan to say, or one they said, kept on the device), Subtext can show the outside view in four parts: how a typical listener in that setting may read it, in words and never as a number ("A one-word 'No' can read as cold"); the reason, which is the convention behind it ("In casual American English a refusal usually comes with thanks or a reason"); what most listeners will not notice, because people overestimate how much others notice them (`docs/FEEDBACK_SAFETY.md`, section 3.8); and the choice, which is to keep it, make the smallest change ("No, thanks, I'm good."), or say it another way. It never claims to know what a real person thought, never reads face or voice, appears at most once per conversation and not in rest mode.

## E. Safety governor

The rules of `docs/FEEDBACK_SAFETY.md` override everything above: rest mode, the reflection budget, quiet hours, no scores. When the governor says "ask for less", D offers nothing new and A raises help.

## Lineage: FlexRead

Subtext's estimation comes from the owner's earlier project FlexRead (EGH Hackathon, team Korewata; an English reader that adapts each sentence to the reader [7]). FlexRead modelled the chance that a reader of level `r` taps a word of difficulty `x`, estimated `r` by maximum likelihood from taps per difficulty band (about five pages to settle in its bot test), and showed pre-written versions of each sentence at CEFR A1 to B2, chosen by `r`. No FlexRead code is reused; the ideas are reimplemented here.

| From FlexRead | In Subtext |
|---|---|
| Tap probability from level and item difficulty | The listener model (`docs/MODEL.md`): the same logistic form, with five per-dimension offsets, an overflow term and a Gaussian prior instead of one level and maximum likelihood. |
| Every unknown word is tapped | Changed. In a live conversation people press for only part of what they lose, so "nobody pressed" uses `1 − π·P(miss)` with `π = 0.6`. `tools/model-sim/press_bias_sim.py`: with 60% of misses pressed, FlexRead-style estimation overstates ability by about 1.2 log-odds and does not improve with more data (a vague phrase actually missed 6 times in 10 is treated as 3 in 10, so help fades too early); press-aware estimation with a prior has a bias of 0.06 to 0.18. The setup pick "I freeze when I miss something" lowers `π`. |
| All levels written ahead, chosen at display time, preloaded so the wait is zero | Each phrase entry carries every help level written ahead (short gloss, why line, home equivalent, line to ask). The live path chooses among them without waiting for a model; Gemini Nano only phrases lines the table does not know, and its result appears after the fast one. |
| Human translations from public-domain sources rather than AI | Home-culture equivalents are written by people from both cultures (section C). |
| "Never interrupt the reading" | "Never interrupt the conversation" (`docs/HEADROOM.md`). |
| Reading streaks, weekly goals, a level shown after each book | Not carried over (AGENTS rule 19). The estimate is used, never shown. |
| ChatGPT API and server logs of every action | Not carried over: no paid API, nothing about the user leaves the device (AGENTS rules 1, 7). |

## Why this stack

Published alternatives for each layer, and why each was adopted or not, are in `docs/MODELS_SURVEY.md`.


| Alternative | Why not |
|---|---|
| A cloud LLM coach | Costs money, sends other people's words away, cannot be verified; Subtext uses AI only to phrase and translate. |
| A fixed curriculum | Teaches what a syllabus expects; D teaches what this person meets, weighted by how often and how much it matters. |
| Emotion or face analysis | Profiles people who did not agree, is prohibited at work in the EU, and invites masking (`docs/CONCEPT.md`). |
| Assimilation coaching | Asks people to replace their culture; C keeps both. |
| A score of how you come across | A grade crowds out the reason: in a classroom experiment, comments alone kept interest and performance higher than grades, and adding a grade to the comments cancelled the benefit [6]. F gives the reason without the grade. |

## Sources

1. Settles, B. & Meeder, B. (2016). A trainable spaced repetition model for language learning. ACL. https://aclanthology.org/P16-1174
2. Yousefi, M. & Nassaji, H. (2019). A meta-analysis of the effects of instruction and corrective feedback on L2 pragmatics. ITL. https://www.jbe-platform.com/content/journals/10.1075/itl.19012.you
3. Nguyen, A.-M. D. & Benet-Martínez, V. (2013). Biculturalism and adjustment: a meta-analysis. Journal of Cross-Cultural Psychology 44(1). https://psychology.fullerton.edu/amnguyen/pdf/jccp2013.pdf
4. Stogianni, M. et al. (2021). An updated meta-analysis of biculturalism and adjustment. https://research.tilburguniversity.edu/en/publications/sample-characteristics-and-country-level-indicators-influencing-t/
5. Bierwiaczonek, K. & Kunst, J. R. (2021). Revisiting the integration hypothesis. Psychological Science. https://duo.uio.no/bitstream/10852/87417/2/09567976211006432.pdf ; reply: Grigoryev, D. et al. (2023). https://research.tilburguniversity.edu/en/publications/the-integration-hypothesis-a-critical-evaluation-informed-by-mult/
6. Butler, R. (1988). Enhancing and undermining intrinsic motivation: the effects of task-involving and ego-involving evaluation on interest and performance. British Journal of Educational Psychology 58(1), 1–14. https://doi.org/10.1111/j.2044-8279.1988.tb00874.x
7. FlexRead, EGH Hackathon, team Korewata (four authors). Code: https://github.com/kamishiro-daichi/EGH-Hackathon ; demo: https://flexread.vercel.app
