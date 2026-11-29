# Responsible use: lessons from the Winny case

Status: 2026-11-22. Not legal advice. Before any commercial use, ask a lawyer.

## Why this file exists

Subtext is open source. Anyone may copy it, change it and ship it. In the Winny case, the developer of a file-sharing program was prosecuted in Japan because some users used the program to infringe copyright. He was convicted at first instance and acquitted on appeal, and the Supreme Court upheld the acquittal in December 2011. The test discussed in that decision asks, in substance, whether a tool that can be used both lawfully and unlawfully was provided while the provider knew and accepted that it was highly probable that people beyond exceptional cases would use it unlawfully; the High Court had looked at whether the software was offered while encouraging use mainly for unlawful purposes.

For Subtext the lesson is practical: the program's lawful purpose must be clear, its design must not be tuned for misuse, and its documentation must not encourage it.

## Ways Subtext could be misused, and what the design does

| Possible misuse | Design response |
|---|---|
| Covertly transcribing people who did not agree | No hidden mode: the listening state, caption strip and microphone indicator are always visible. A participant notice is shown before every meeting. Audio is never stored or exported. Raw transcripts are off by default. |
| Building a profile of another person (what they miss, how they talk) | The twin can only be built from the user's own taps and answers. There is no speaker identification and no per-speaker statistics. No feature computes anything about who said a line. |
| Exploiting someone's weak spots (for example hiding a condition from a person who tends to miss conditions) | The twin never leaves the device except as a file the user exports. There is no API, no remote access, no import of another person's twin, and no feature that scores or rewrites a message to be harder for a listener. The product works in the opposite direction: it surfaces conditions and corrections. |
| Sending other people's words to a cloud service | Rule 1 and the on-device guard (AGENTS rules 1, 2, 15). Only fictional practice lines can reach the cloud, after consent. |
| Speaking for the user or imitating a voice | Subtext never speaks model output. Repair phrases are text the user says in their own voice. Practice voices are the browser's built-in voices reading fictional lines. |
| Charm as a weapon: optimising how much another person likes or complies with the user | The objective is the user's own headroom and repaired misunderstandings, never another person's reaction. No closeness score per person, no persuasion scripts (flattery, urgency, scarcity, authority), and a warning when the user's own tiredness rises while help is used more (`docs/HEADROOM.md` §4). |
| An employer monitoring or scoring staff with it | No team, manager or organisation mode; no export of a person's model or progress to anyone but that person; no camera and no analysis of faces, tone or emotion (`docs/CONCEPT.md`). |
| Using live help where it is not allowed (exams, interviews, some workplaces) | The README and the first-run notice tell users to follow the rules of the place they are in. |

## What Subtext does not replace

Subtext narrows the gap at the moment of doing: it holds what a listener would drop while the talk goes on. It does not replace diagnosis, accommodations at school or work, or help with a person's home situation, and it must never be presented as a reason to withhold them (`docs/THEORY.md` section 2a).

## Rules for contributors

1. Do not add features whose main use would be unlawful or harmful to other people: hidden recording, audio export, speaker identification, profiling of non-users, persuasion or manipulation scoring.
2. Keep the participant notice and the visible listening state. A fork that removes them is not Subtext.
3. Describe the project by its lawful purpose. Do not advertise or discuss uses that break the law or other people's privacy.
4. Answer misuse reports. Record what was reported and what was changed.

## Sources

- Supreme Court of Japan, decision of 19 December 2011 (Winny case), Keishu vol. 65 no. 9 p. 1380.
- Case notes: Ritsumeikan Law Review 2012 no. 5–6 (Toyoda); Waseda Law Review vol. 85 no. 4 (Onogami); Keio Law Journal (Kamei).
