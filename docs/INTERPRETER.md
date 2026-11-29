# The interpreter

`Follow a conversation` listens to another person, says what they meant (in plain English, or translated into the
user's language), and offers replies the user could say. This note says how the replies are chosen and what the user can rely on. The privacy
rules are in `AGENTS.md` (rule 20); nothing here changes them.

## What the user sees

1. The other person's words, as heard, and what they meant. In **plain English mode** (the other person speaks
   English and the user reads English, the default for the English build) nothing is translated: the line says what
   kind of line it is and what to remember ("They're asking you to do something. Remember: Friday at 3 pm."), and a
   model, when there is one, restates it in plain words. Otherwise it is the translation, which does not wait for the
   replies.
2. A short note when a line contains an expression the dictionary knows ("Maybe another time" usually declines). It
   explains the expression, never the person (AGENTS rules 12 and 17).
3. Replies under the waterline, headed by the line they answer. Tapping one shows it large.
4. Two fixed replies, "say that again" and "speak more slowly", on every turn.
4b. Speed. The rules read every partial result as it arrives (about 1 ms for a long line, measured), so the keep list
   and "kept so far" show words while the speaker is still mid-sentence, dimmed, and the final words replace them.
   The wait that remains is the recognizer's own: on-device recognition delivers partial results every few hundred
   milliseconds. A reply card appears only after a sentence ends; a model's improvements arrive after that.
4a. "Kept so far in this conversation": the same items the video mode pins (negations, conditions, changes, limits,
   times, dates, amounts), newest first, in a quiet list under the replies, so the listener does not have to hold the
   first half of the talk in mind. It lives on this screen only and is cleared when the screen is left.
5. A box to type a line the user heard, so the screen works without a microphone or speech recognition.
   Above it, a conversation deck: five fixed cards for when nothing was asked (show the line was heard, keep the
   speaker talking, ask for a moment, change the subject, end politely). They guess nothing about the speaker.
6. A box for the user's own words: written in the user's language, put into the other person's language on the
   device, and shown large. It is there only where the browser can translate on the device.

## What it listens to

Where speech recognition runs on the device (desktop Chrome and Edge), the start sheet offers three sources:

- **The microphone**: someone near the user. This is the default.
- **A browser tab (a video call)**: the browser's own picker asks which tab, and the user leaves "Also share tab
  audio" on. `src/interpret/tab.ts` stops the picture track at once and hands the sound track to on-device
  recognition (`SpeechRecognition.start(track)` with `processLocally`). The screen is the same as for the microphone.
- **A video or lecture in a browser tab**: the same source in watch mode. Nobody waits for a reply, so the list
  under the waterline is not "You can say" but "To keep" (`src/interpret/keep.ts`, rules only). It starts from
  the small words an ear loses first, because one of them turns a sentence around: a negation ("can't submit"), a
  condition ("unless you already registered"), a change ("moved from room 204 to room 310"), a limit ("only the
  first two chapters"). Then every time, date and amount exactly as it was said, with the words around it, and
  every line that tells the listener to do something. Tapping an item hides it and leaves the words around it with
  a gap, so the listener can say it from memory once and tap again to check. Nothing is counted or marked right or
  wrong (AGENTS rule 19).
  The list stays while the speaker goes on, so the listener does not have to hold those things in their head or
  find them again in a transcript. It keeps the newest 12 items and is gone when the screen is left; nothing is
  stored.

The tab sources are never offered where recognition would use the browser's speech service: the sound of a shared
tab does not leave the device. Stopping the conversation, or the browser's "Stop sharing", releases the tab.

Not yet checked on a real device: these two sources are covered by unit tests and by browser tests with a staged
picker and recognizer, not by a run against a real call or video.

## How replies are chosen

Rules first, a model second. Both run on the device unless the build is set up for the paid cloud tier.

- **Rules (`src/interpret/situations.ts`).** The words from the last real question, request, offer or invitation to the
  end of the turn are matched against a table of situations: yes/no questions (the short answer follows the
  verb: "Are you free?" gives "Yes, I am." and "No, I'm not."), polite requests, "Do you mind if...?" (where "No, I
  don't mind" means yes), invitations, offers, checks ("Does that make sense?" always includes an honest "I didn't
  understand"), ordering and paying, and greetings and thanks. Speech recognition gives no punctuation, so the
  rules never depend on a question mark. Words inside a longer sentence ("I don't know what time it is") are not
  taken for a question. Every reply is a pair of sentences, one in each language, written once
  (`src/i18n/interpreter-lines.ts`; Japanese speech is read by `src/rules/ja/situations.ts`).
- **Readback.** When a line states a time, a date or an amount, one reply asks the speaker to confirm it using only the
  words that were said: "Just to check: 25 dollars, Friday, right?". It cannot be wrong about the figure because it
  copies it.
- **A line to ask.** An expression from the dictionary brings its own clarifying question ("Would another day work
  better?").
- **Replies appear while the turn is still being said**, before the pause that ends it and before any model answers.
  They work offline and the same way every time.
- **The model refines, it does not replace.** When the device has a model, its replies pass `checkedReplies` first:
  at most 140 characters, in the speaker's language, and no time, amount or name that the other person did not say
  (a blank "..." is how the model leaves a fact for the user to fill). A reply that passes takes the place of the rule
  reply of the same kind, so the list does not move while it is read; a readback is never replaced. If the model
  fails or is absent, the rule replies stay.
- **Plain English mode.** Each reply says in a few words what it does ("Says yes.", "Checks that you heard it
  right."), taken from the line's own entry or from its kind (`plainMeaning`, `plainKinds` in
  `src/i18n/interpreter-lines.ts`); an expression's dictionary gloss becomes the note on the phrase. A model's
  restatement of the line (`checkedRestatement` in `src/interpret/plain.ts`) is shown only if it is short and its
  figures are exactly the line's: it may not add a time or an amount, and it may not drop one.
- **Context.** The model also gets the one or two turns before, marked as context only, so a short "And you?" or
  "Why?" is understood.

## What stays on the device

The replies, the notes and the readbacks come from rules and need no network. The user's own words in the box are
translated by the Chrome Translator API or Gemini Nano, never by a cloud service. Nothing from an interpreted
conversation is stored.

## Limits

- The rules cover English well and Japanese lightly. Other languages get the model's replies only.
- A table of situations cannot know the user's facts; replies that need one (a name, a place, a time) are blanks
  marked "...", for the user to say in their own words.
- It has not been measured with real conversations. The whole chain (speech, on-device translation, model replies) still has to be tried on a real desktop Chrome or Edge.
