# Judge guide

Live app: https://subtext.subtext-hack.workers.dev (desktop Chrome gives the best result; no sign-in, no microphone needed)

## Testing instructions (paste into Devpost)

No account, key or microphone is needed. Open the live app in desktop Chrome and follow the three checks below, about three minutes in total.
1. Choose "Try a recorded one". Three fictional friends talk, pause for your reply, and leave you a memo when you stop.
2. Choose "Follow a conversation", open "Type what they said", and type: Let's meet at 3 pm. Actually, make it 3:30. The new time is shown with the old one struck through, and a reply reads it back.
3. Choose "Read a message", then "Try an example". It lists what the message asks of you.
Live voice input is English only, needs the on-device English speech pack, and was not tested on a real microphone, so please judge the app from the typed line and the recorded conversation. The video's speech is scripted.

## What we care about most (look here)

1. **Nothing is invented.** Every time, day and amount shown is checked against the words that were said. Type "Dinner costs $25 each" and the money shows exactly $25. A model's answer is dropped if any number differs.
2. **A change is kept, not overwritten.** In "Let's meet at 3 pm. Actually, make it 3:30", the new time is highlighted and the old one stays struck through beside it, so you can confirm it before planning your day.
3. **Phrases get a note, people get none.** "I'll see if I can make it" shows what the phrase usually means and a question to ask ("So you might not make it?"). There is never a guess about the speaker.
4. **Replies you can show or say.** Tap a reply to show the screen to the other person, or say it. One reply is always the honest one, such as asking them to say it again.
5. **It stays on the device.** The badge on each result says where it ran ("AI off", "On-device AI", or cloud). In the deployed build, other people's words never leave the device. The Firebase pieces (AI Logic, App Check, Remote Config) are in `src/ai/firebase-sdk.ts`.
6. **Honest limits.** Early guesses are labelled, and the app shows the answers that support them.

## Lines to try (typed, in "Follow a conversation")

| Type this | Look for |
|---|---|
| the midterm has been moved to room 204, not the main hall | the place and the "not" stay on screen |
| Let's meet at 3 pm. Actually, make it 3:30. | the new time, with the old one struck through |
| Could you send me the draft by Friday at 3 pm? | a request, with "Friday, 3 pm" kept and read back |
| I'll see if I can make it. | a note on the phrase and a question to ask |
| Do you mind if we eat at 7:30 tonight? | in English "No" means go ahead, and a reply says so |

## If something does not work

- No "AI on-device" badge: Gemini Nano needs desktop Chrome 148 or later with the built-in AI requirements. The rules still work and the badge says "AI off". This is expected.
- Live voice shows nothing: use "Type what they said" instead.
