# Feedback safety: never score the person

Status: owner's priority, 2026-11-25. Any feedback Subtext gives must help the next conversation without turning the person into a score. These rules apply to every screen, the memo, How you listen, plans and reflection. AGENTS rule 19 makes them binding.

## 1. Why this matters

- **Feedback can make things worse.** In a meta-analysis of 607 effect sizes, feedback interventions improved performance on average (d = .41), but more than a third of them decreased performance; they work less well the more they move attention away from the task and towards the self [1][2].
- **Reviewing a conversation can become rumination.** Post-event processing, the repeated reconsideration of one's own performance after a social situation, is described as a maintaining factor of social anxiety [3][4]. A reflection feature can feed it if it invites dwelling.
- **Tracking can create perfectionism.** Sleep researchers named "orthosomnia" after patients whose preoccupation with perfect tracker data made their sleep worse [5].
- **Kindness to oneself goes with fewer symptoms.** Self-compassion is strongly and inversely associated with depression, anxiety and stress (r = −0.54 across studies) [6].

## 2. What Subtext never shows

- A score, grade, percentage, rank, level or trend line about the person.
- A list or count of misses after the conversation has ended.
- Streaks, daily goals, reminders to practise, or anything that can be "broken".
- Comparisons with other people or with an ideal.
- Any measure of the user's voice, intonation, face or gaze. Subtext does not measure them (AGENTS rule 12, `docs/CONCEPT.md`), and scoring them would point attention at the self, the pattern [2] finds least effective.

## 3. How feedback is given

1. **Task, not self.** Words describe the moment, not the person: "The time changed to 7:30", never "You missed the time". "This plan did not fit this moment", never "You failed".
2. **Successes stay, misses fade.** The memo and How you listen accumulate what the user handled and never forget it. A miss is visible only during the conversation it happened in; afterwards it exists only as a fact in the memo (the corrected time) and as model numbers the user can inspect, never as a list of failures. Formally, the display weight of a miss at age `Δt` is `e^(−Δt/τ)` with `τ` = the length of that conversation, and it is never shown in a later session; successes have weight 1 forever.
3. **One suggestion at most.** A memo shows at most one "next time" and only beside at least one thing handled.
4. **A plan takes the blame.** A plan that did not help twice is retired with "This plan did not fit. Try another?" The person is never the cause in Subtext's words.
5. **Reflection has a budget.** After a conversation: one moment, four cards, about a minute, ending in a plan. It is optional and skipping costs nothing. The same moment is never offered twice. No reflection is offered when the user marked the conversation "hard" or "tired", and none during quiet hours the user sets (default 22:00–07:00).
6. **Rest mode from the user's own taps.** When at least 3 of the last 5 conversations were marked "hard" or "tired", Subtext asks for less: no new plans, no reflection, more help in the live screen (the help target moves to "More", `docs/MODEL.md` §5), and the memo shows only what was handled. It says so once: "A hard stretch. Subtext will ask for less for a while." Below it, one quiet line: "If you have felt low for a while, talking to someone you trust or a professional can help," with the 988 Suicide & Crisis Lifeline for the US. Subtext infers nothing; it follows the user's taps, which stay on the device and can be deleted.
7. **Kind, not cheerful.** After a hard conversation the memo leads with something true and modest ("You stayed in it for 12 minutes."), never praise the user did not earn and never "Great job!".

8. **Correct the two known biases, never about a specific person.** People overestimate how much others notice them: students in an embarrassing T-shirt guessed about half the room noticed; about a quarter did [7]. After conversations people underestimate how much their partners liked them [8]. So Subtext never asks "how did they feel about you?" (the answer is biased against the user), and the memo after a conversation the user marked hard may carry one general line, never about the partner: "People notice our stumbles less than we think." or "After a talk, people usually like us more than we guess."

## 4. How we check it

- Unit tests: no UI string or memo template contains a score, percentage, rank, "wrong", "fail" or "missed" about the person; no screen after a conversation lists misses; rest mode triggers at 3 of 5 and removes reflection and new plans.
- A wording review of every English and Japanese string against section 3 before submission.
- In any study (`docs/SELFCARE.md` §5), the user's own "tired" taps are a safety outcome: a version that raises them is not shipped.

## Sources

1. Kluger, A. N. & DeNisi, A. (1996). The effects of feedback interventions on performance. Psychological Bulletin 119. https://scholars.huji.ac.il/node/1802
2. Kluger & DeNisi (1996), abstract. https://pluto.huji.ac.il/~mskluger/files/Download/Kluger%20&%20%20DeNisi%20abstract.doc
3. An analysis of post-event processing in social anxiety disorder. Clinical Psychology Review 28(6), 2008. https://pubmed.ncbi.nlm.nih.gov/18294745/
4. A comprehensive review of the cognitive determinants of anxiety and rumination in social anxiety disorder. Behaviour Change, 2016. https://www.cambridge.org/core/product/4B20CF8E456E0AA6A8FC458300E163B1/core-reader
5. Baron, K. G. et al. (2017). Orthosomnia: are some patients taking the quantified self too far? Journal of Clinical Sleep Medicine 13(2). https://pmc.ncbi.nlm.nih.gov/articles/PMC5263088
6. MacBeth, A. & Gumley, A. (2012). Exploring compassion: a meta-analysis of the association between self-compassion and psychopathology. Clinical Psychology Review 32(6). https://pubmed.ncbi.nlm.nih.gov/22796446/
7. Gilovich, T., Medvec, V. H. & Savitsky, K. (2000). The spotlight effect in social judgment. Journal of Personality and Social Psychology 78(2). Summary: https://www.psychologytoday.com/ie/blog/are-we-born-racist/201206/the-spotlight-effect
8. Boothby, E. J. et al. (2018). The liking gap in conversations: do people like us more than we think? Psychological Science 29(11). https://pubmed.ncbi.nlm.nih.gov/30183512/
