# Evaluation plan: how we will find out whether the keep list helps

Status: a plan, not a result. Subtext's video mode (`docs/INTERPRETER.md`, "What it listens to") has not been tested with listeners. This file says what we can show without recruiting people, what we can learn from very few people, and what the literature does and does not support. Nothing here is a claim about benefit.

## 1. What the background says (and where it stops)

| Idea | What it says | How we use it | Limit |
|---|---|---|---|
| Working memory is small | Children and adults with ADHD show working-memory deficits against controls; verbal storage d about 0.47 and verbal central executive d about 0.43 in one meta-analysis ([Martinussen et al. 2005](https://pubmed.ncbi.nlm.nih.gov/15782085/), effect sizes tabulated [here](https://pmc.ncbi.nlm.nih.gov/articles/PMC4264104/table/T4)); a review of 38 adult studies exists ([Kofler et al. 2013](https://pubmed.ncbi.nlm.nih.gov/23688211/)) | Why holding the first half of a talk in mind is costly, and why the list sits outside the head | Group averages. They do not tell us any one person's capacity, and Subtext does not diagnose |
| Training does not transfer | A meta-analysis found short-term gains on trained tasks and no convincing generalisation ([Melby-Lervag and Hulme 2013](https://pubmed.ncbi.nlm.nih.gov/22612437/)) | Why Subtext supports instead of trains | Says nothing about external aids either way |
| Retrieval beats restudy | Practice tests beat restudying ([Adesope et al. 2017](https://rex.libraries.wsu.edu/esploro/outputs/journalArticle/Rethinking-the-Use-of-Tests-A/99900601154801842)); 49 effect sizes, n = 5374, 57% medium or large ([review citing it](https://link.springer.com/10.1007/s10648-021-09595-9)); d = 0.56 in psychology classes ([Schwieren et al. 2017](https://journals.sagepub.com/doi/10.1177/1475725717695149)) | Why tapping an item to hide it and say it from memory is in the design | Mostly studied with students and text. Not tested on live speech or on this interface |
| Benefit at low capacity is contested | Agarwal et al. 2017 reported a larger benefit at lower working memory (r = -.42 after two days); Fordyce et al. 2025 did not reproduce it in three experiments; Zheng et al. 2023 found it only for easy material (see `docs/LITERATURE.md`) | Nothing: we do not expect the target group to gain more | Do not repeat the claim that lower-capacity listeners gain more |
| Captions cost attention | Combining time-locked sound with delayed, imperfect text raised fatigue in one study ([Am J Audiol 2025](https://pubs.asha.org/doi/full/10.1044/2025_AJA-25-00018)) | Why we pin a short list instead of captioning everything | One lab study with listeners at a set difficulty |
| Highlighted keywords can help | Prototypes with keyword highlighting reduced self-reported load and raised comprehension against plain captions, n = 24 ([arXiv 2603.15977](https://arxiv.org/html/2603.15977v1)) | Closest published design to ours | Deaf and hard-of-hearing STEM learners, a pilot, not our users |
| Choice time | Decision time grows with the log of the number of choices ([Hick's law](https://en.wikipedia.org/wiki/Hick%27s_law)); a simple visual reaction is about 190 ms ([overview](https://encyclopedia.pub/entry/28598)) | A rough bound on how fast a pinned item can be acted on | HCI papers argue Hick's law does not simply mean "fewer is better" ([Liu et al.](https://core.ac.uk/download/362232415.pdf)). We cap lists for space and scanning, not because the law demands it |

## 2. What we can show with no participants

These are measurements of the software, not of people.

1. **Detection quality.** Label a set of English sentences for the turning words (negation, condition, change, limit), the figures and the instructions, with the authors' labels marked as such (the existing evaluation tables do this, `data/eval/README.md`). Report precision and recall per kind, and the false-alarm rate on talk with nothing to keep. The change and limit cues are new and unmeasured today.
2. **Speed.** Report the time to read a line (about 1 ms for a long line, enforced by a test), and the time from a partial recognition result to the item being on screen, measured in a real browser. The recognizer's own delay is outside our control and is reported separately.
3. **Load on the list.** On public, freely licensed lecture transcripts, count items per minute and the number on screen at once. If the list regularly exceeds about four items, the design fails its own working-memory argument and the cap or the grouping must change. This is a check of our design against the cited limit, not a result about people.
4. **A simulated listener** (the repo already has simulated listeners for the listener model, `docs/MODEL.md`): a listener who holds about four chunks and forgets at a set rate, with and without the list. It can show the direction of the effect under stated assumptions. It cannot show that real people behave like it, and it must be labelled a simulation wherever it is quoted.

## 3. What we can learn from very few people

Recruiting people with ADHD or ASD at scale is hard (an accessibility-research writer notes users with disabilities are poorly represented in recruiting databases, [NN/g](https://www.nngroup.com/articles/mobile-accessibility-research/)). Small-sample designs are accepted in this field: single-case studies with six participants and a multiple-baseline design appear in assistive-technology work ([JMIR 2024](https://rehab.jmir.org/2024/1/e59315)), and a review of HCI accessibility evaluation suggests single-subject designs may fit these groups better than group trials ([summary](https://uxdesign.cc/evaluating-technologies-with-and-for-visually-impaired-people-124016cf0352)).

Plan, smallest first:

1. **N-of-1 on the owner (ABAB).** Same person, public lectures of equal length. Phase A: listen normally. Phase B: listen with the list. Repeat. After each lecture, answer questions about the turning words and figures (built from the lecture's own transcript). The outcome is the share of those items recalled, plotted per lecture. This tests the tool, not the owner, and it is one person.
2. **Multiple baseline across 3 to 6 volunteers.** Each starts the list at a different time, so a change at the start of use, not over time, is what counts. Volunteers can be people who listen in a second language, a group that is easier to reach than a diagnosed group, which is also the group Subtext's story is about. It does not stand in for the ADHD and ASD groups, and we will not say it does.
3. **Optional in-app feedback.** A person may tap "useful" or "not useful" on an item kind. Only counts per kind are kept, on the device, and only the person can export them. This must be reviewed against AGENTS rules 19 and 20 before it is built: it must never score the person and never keep conversation text.

## 4. Before any study with people

- Review by the researchers' institution for human-subjects work. Requirements differ by place and we have not looked them up.
- Informed consent, including that speech from videos is played to the participant and is not recorded by the app.
- No claim about ADHD, ASD or any condition from a sample that was not selected and assessed for it.
- Report the numbers as they come, including no effect.

## 5. What we will say until then

"Designed on working-memory and retrieval research. Not yet tested with listeners. Here is what we measured about the software, and here is the small study we will run."
