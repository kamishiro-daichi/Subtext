# Memory: what Subtext keeps, for how long, and why

Status: owner's direction, 2026-11-25. Some people follow a conversation in the moment and still lose the work: the task, the change, the condition, before they can act on it. This file sets how Subtext helps at three points (in the moment, right after, and when it matters) and how its own memory is built.

## 1. Two stores, like the brain's

Complementary learning systems theory holds that the brain keeps a fast store for specific episodes and a slow store that gradually consolidates them into general knowledge; keeping the two apart lets new episodes be learned without overwriting what is already known [1][2]. Agent memory systems copy this split, for example the in-context and out-of-context tiers of MemGPT, now Letta (Apache-2.0) [3].

| | Fast store: episodes | Slow store: the twin |
|---|---|---|
| Holds | Pins from a conversation (request, deadline, number, name, condition, correction, question to me), each with a state | Numbers only: how this person listens, phrase half-lives (`docs/TWIN.md`, AGENTS rule 15) |
| Lives | Until done or deleted; done pins leave after 7 days, others after 30 unless kept (defaults the user can change) | Until the user deletes it |
| Learns from | The rules, on the device | The episodes: each one updates the twin with the steps in `docs/MODEL.md` |
| Written by | Rules; the user edits. A model never writes memory (AGENTS rule 10) | The update equations |

Consolidation has a privacy property: the long-lived store holds no one's words, so episodes can expire without losing what was learned about how the user listens. Raw transcripts stay off by default (AGENTS rule 4).

## 2. In the moment: say it back

The most reliable fix happens while the other person is still there. Closed-loop communication, a call-out followed by a check-back and a confirmation, is a standard safety practice in healthcare and aviation [4]; in simulated clinical crises, anaesthetists who read back an item of information were 8.27 times more likely to know it afterwards than those who gave no verbal response [5]. Saying something aloud also helps the speaker remember it (the production effect) [6][7].

So for a task pin Subtext can show a readback line built by rules from the pin, never by a model: "Just to confirm: the report, by Friday?" It is suggested only when the value-of-information rule says asking is worth it (`docs/MODELS_SURVEY.md` section 5). The user says it; Subtext never speaks for them (AGENTS rule 17).

## 3. The moment, tagged: "Went by fast"

A pin gets the state **Went by fast** when any of these holds:

- "What was that?" was pressed within 15 seconds of it and the part was not resolved;
- its key slot's miss probability was above the help target while the backlog was high (`docs/MODEL.md`, overflow term);
- another key pin came within a few seconds of it.

The label describes the moment, never the person: "Went by fast", never "You missed". AGENTS rule 19 still holds: no count, no summary of misses, no trend. The state sits on the pin with a confirm action; at most one pin per memo is suggested as the one to confirm, the one with the highest stakes (`docs/FEEDBACK_SAFETY.md`, one suggestion). The state clears when the user confirms the pin, edits it, or its date passes.

## 4. Right after: save it, so you can let go

Saving one file before studying another improved memory for the new file, but not when the saving was described as unreliable [8]. Offloading frees capacity, but people tend not to keep in their heads what they have stored elsewhere, and they decide to offload from beliefs about their memory that do not always match how it performs [9]. So the memo has to be trustworthy enough to let go: every pin is checked by rules against the original sentence, the original stays one tap away (AGENTS rule 10), and the end of a conversation says plainly that the pins are saved on this device.

## 5. Group by where the topic changed

People segment ongoing activity into events, and memory is updated at the boundaries [10]. Memory for links across a boundary is weaker than within one event [11], and cueing boundaries improved memory for everyday events in younger and older adults [12]. So the memo groups pins by topic segment, split at a long pause or a topic marker ("Next", "Moving on", "One more thing"), and keeps a task's who, what and when on one card even when they were said on both sides of a boundary. A correction ("let's make that Friday") updates the earlier pin and keeps the old value visible as changed.

## 6. When it matters: bring one back

Generative Agents retrieve memories by a weighted sum of recency (exponential decay), importance and relevance [13]. Subtext uses the same form with fixed weights and no model: importance is the pin's stakes (a request to the user or a deadline ranks high), relevance is a due date coming up or the user starting a conversation with the same title, recency decays. One card at a time, shown when the user opens the app or starts that conversation. There is no push notification: web push needs a push server, which Subtext does not have (AGENTS rule 7).

## 7. What is taken from AI memory designs

| Design | Taken | Not taken |
|---|---|---|
| Complementary learning systems [1][2] | Fast episodes, slow consolidated model | |
| MemGPT / Letta [3] | Two tiers | The model editing its own memory with tools (AGENTS rule 10) |
| Generative Agents [13] | Recency, importance, relevance | Embeddings and model-written reflections |

## Sources

1. McClelland, J. L., McNaughton, B. L. & O'Reilly, R. C. (1995). Why there are complementary learning systems in the hippocampus and neocortex. Psychological Review 102(3).
2. Kumaran, D., Hassabis, D. & McClelland, J. L. (2016). What learning systems do intelligent agents need? Complementary learning systems theory updated. Trends in Cognitive Sciences 20(7).
3. Packer, C. et al. (2023). MemGPT: towards LLMs as operating systems. https://arxiv.org/abs/2310.08560 ; Letta (Apache-2.0): https://github.com/letta-ai/letta
4. AHRQ TeamSTEPPS. Tool: Check-Back (or Repeat-Back). https://www.ahrq.gov/teamstepps-program/curriculum/communication/tools/checkback.html
5. Boyd, M. et al. (2014). Read-back improves information transfer in simulated clinical crises. BMJ Quality & Safety 23(12), 989–993. https://doi.org/10.1136/bmjqs-2014-003096
6. MacLeod, C. M. et al. (2010). The production effect: delineation of a phenomenon. Journal of Experimental Psychology: Learning, Memory, and Cognition 36, 671–685.
7. MacLeod, C. M. & Bodner, G. E. (2017). The production effect in memory. Current Directions in Psychological Science. https://journals.sagepub.com/doi/10.1177/0963721417691356
8. Storm, B. C. & Stone, S. M. (2015). Saving-enhanced memory: the benefits of saving on the learning and remembering of new information. Psychological Science 26(2), 182–188.
9. Risko, E. F. & Gilbert, S. J. (2016). Cognitive offloading. Trends in Cognitive Sciences 20(9), 676–688. https://doi.org/10.1016/j.tics.2016.07.002
10. Zacks, J. M. et al. (2007). Event perception: a mind-brain perspective. Psychological Bulletin 133(2); Radvansky, G. A. & Zacks, J. M. (2017). Event boundaries in memory and cognition. https://pmc.ncbi.nlm.nih.gov/articles/PMC5734104
11. Ezzyat, Y. & Davachi, L. (2011, online 2010). What constitutes an episode in episodic memory? Psychological Science. https://pmc.ncbi.nlm.nih.gov/articles/PMC4451827
12. Gold, D. A., Zacks, J. M. & Flores, S. (2017). Effects of cues to event segmentation on subsequent memory. Cognitive Research. https://pmc.ncbi.nlm.nih.gov/articles/PMC5258781
13. Park, J. S. et al. (2023). Generative agents: interactive simulacra of human behavior. UIST. https://arxiv.org/abs/2304.03442
