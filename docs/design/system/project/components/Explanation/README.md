# Explanation

What "What was that?" opens: the line you just missed, what it usually means, and two answers.

**Parts, in order:** who said it and how long ago (`mist`); the line as said with the phrase marked by a dotted underline (`t-pin`); the usual meaning in one line (`t-meaning`); why, in one quiet line, only when it helps; the meaning in the user's language when they chose one (`t-body-ja` weight 700 for Japanese); then "Got it" (light button) and "Still lost" (outline on deep).

**The consumer provides** the speaker, the time, the line, the marked phrase, the short meaning from the dictionary, and optionally a why line and a translation.

**Behaviour:** "Got it" and "Still lost" are the listener model's observations. "Still lost" adds a `RepairLine` below.

**Accessibility:** focus moves to the meaning when the panel opens and returns to "What was that?" when it closes.

| Do | Don't |
|---|---|
| Use the same short meaning on Start, here and in the memo. | Write a second, longer meaning for the same phrase. |
| Keep the why line under ten words, in plain words. | Use words such as "tentative" or "unconfirmed". |
| Offer "In Japanese" only when the user's language is not the line's. | Offer "In English" on an English line. |
