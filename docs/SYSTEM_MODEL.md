# System model and flowcharts

How Subtext is put together, from the code as it stands on the `feature/fixed-keep-display` branch. Diagrams are
Mermaid (GitHub draws them). Where something is unmeasured or not yet checked on a real device, the text says so.

## 1. What goes in, what comes out

| | |
|---|---|
| In | Another person's speech (microphone, or the sound of a browser tab), or text typed or pasted by the user |
| Out | On screen only: what the line meant, a few things to keep, replies the user could say, words to ask about |
| Never out | The other person's voice or words do not leave the device in the deployed build (`VITE_INTERPRETER_CLOUD` is off) |
| Stored | Nothing from a conversation. Settings (language, number and place of kept items) stay in IndexedDB |

## 2. Overview

```mermaid
flowchart LR
  subgraph Device["The user's device (browser)"]
    direction LR
    SRC["Source<br/>microphone | tab sound | typed text"] --> SR["Speech recognition<br/>on the device"]
    SR -->|"partial words, every few hundred ms"| RULES
    SR -->|"final line"| RULES
    SRC -->|"typed text"| RULES
    RULES["Rules + dictionary<br/>negation, condition, change, limit,<br/>time, date, amount, place, task"]
    RULES --> KEEP["Keep list<br/>3-5 fixed places"]
    RULES --> REPLY["Replies<br/>from situations table"]
    RULES --> WORDS["Recent words<br/>last 6 s, memory only"]
    NANO["Gemini Nano (if present)<br/>refines replies"] -.->|"checked before use"| REPLY
    REPLY --> SCREEN["Screen"]
    KEEP --> SCREEN
    WORDS -->|"What word? / ? key"| SCREEN
    SCREEN --> IDB[("IndexedDB<br/>settings only")]
  end
  CF["Cloudflare<br/>serves static files once"] -.-> Device
  FB["Firebase<br/>App Check, Remote Config"] -.-> Device
  CLOUD["Gemini cloud<br/>off by default"] -.->|"only if built for the paid tier<br/>and the user agrees"| Device
```

Solid lines run on the device. Dotted lines are optional or fetch only the app and its settings; no conversation
passes along them.

## 3. What happens to one line (watch mode)

```mermaid
flowchart TD
  A["Words arrive<br/>(partial or final)"] --> B["Stamp each new word<br/>with performance.now()"]
  B --> C{"Final line?"}
  C -- "no (partial)" --> D["Run the rules on the partial text"]
  C -- "yes" --> E["Run the rules on the final text"]
  D --> F["Wanted items = dimmed provisional"]
  E --> G["Wanted items = final"]
  F --> H["Slots.update(wanted)"]
  G --> H
  H --> I{"Item already<br/>on screen?"}
  I -- "yes" --> J["Keep its place"]
  I -- "a provisional version of it" --> K["Take that version's place,<br/>show the final text"]
  I -- "new" --> L["Fill a free place;<br/>if none, the oldest drops out"]
  J --> M["Screen"]
  K --> M
  L --> M
  E --> N["Also: replies, readback,<br/>dictionary note"]
  N --> M
  O["User presses What word? or ?"] --> P["Words from the last 6 s<br/>(not the newest 250 ms),<br/>newest first, small words dropped"]
  P --> Q{"In the dictionary?"}
  Q -- "yes" --> R["Show its usual meaning"]
  Q -- "no" --> S["Show the question to ask the speaker"]
  T["30 s later, or Stop"] --> U["Word buffer cleared"]
```

## 4. What is kept, and what is not

A line adds items to the keep list only when the rules find one of these. Each item shows the speaker's own words.

| Kind | Examples | How |
|---|---|---|
| not | "can't submit", "not the 15th" | negation rules; "..., not X" contrast |
| condition | "unless you already registered" | condition rules |
| change | "moved", "no longer", "closed", "sold out" | cue words with the few words after them |
| limit | "only", "except", "at least", "up to" | cue words with the few words after them |
| figure | "Friday at 3 pm", "40 percent", "room 204", "gate B12" | time, date, amount, place rules; a correction keeps the last value and names the one it replaced |
| task | a request or instruction with nothing else in it | the line itself, whole |

Not kept: the gist of a sentence, small talk, filler. Rules only; nothing is summarised or invented (AGENTS rules 10, 12).

### The fixed-place model

Let the keep list have `K` places (3 to 5, default 4) and let `W` be the items the rules want shown now, in priority order.

1. An item already in a place stays in that place while it is still in `W`.
2. A dimmed provisional item that has grown into its final form (same kind, one containing the other) takes the place the dimmed one had.
3. Remaining items fill free places in order of appearance.
4. An item that is no longer among the newest `K` leaves its place, and the place is free for the next one.

Result: while the listener reads item `i`, item `i` is where it was. Tested in `src/interpret/slots.test.ts`.

### The recent-words model

- Each word first seen in a partial result is stamped with the page clock (`performance.now()`), because the recognizer gives no time per word.
- At the press time `t`, candidates are words stamped in `[t - 6 s, t - 250 ms]`, so a word still arriving is not offered.
- Recognizer times lag the voice, so the listener picks the word; the app does not guess it.
- Words are dropped after 30 s, on Stop, and when the screen is left. Nothing is written anywhere.

## 4b. Reading it as a listener

```mermaid
stateDiagram-v2
  [*] --> Start
  Start --> Choosing: Follow a conversation
  Choosing --> Listening: source chosen (mic or tab)
  Choosing --> Typing: no speech recognition here
  Listening --> Listening: words arrive, items settle in place
  Listening --> Words: What word? / ?
  Words --> Listening: Close
  Listening --> Hidden: tap an item (say it from memory)
  Hidden --> Listening: tap again (check)
  Listening --> [*]: End (everything cleared)
  Typing --> [*]: End
```

## 5. Trust boundaries and fallbacks

```mermaid
flowchart LR
  subgraph Inside["Inside the device"]
    A["Voice / tab sound"] --> B["On-device recognition"]
    B --> C["Rules"]
    C --> D["Screen"]
  end
  E["Browser speech service (some Android Chrome)"] -.->|"not used: the build refuses this route"| B
  F["Gemini cloud"] -.->|"off unless built paid + user agrees"| C
  D --> G["Nothing stored"]
```

| If this is missing | The app does this |
|---|---|
| On-device speech recognition | The user types or pastes what was said; everything else works |
| Gemini Nano | Rule replies stay; nothing is refined; the badge says "AI off" |
| Network | Works offline after the first load (service worker caches the app files only) |
| A word the dictionary lacks | The question to ask the speaker is shown instead of a meaning |

## 6. What is measured, and what is not

| Claim | Status |
|---|---|
| Rules take about 1 ms on a long line | Measured (processing time only) |
| Delay from a spoken word to the screen | **Not measured** on a real device; it is dominated by the recognizer |
| Keep-list recall on everyday announcements | 33 of 33 details on a 20-line set written by the author; this is not real speech |
| Fewer missed details for the listener | **Not tested**; planned as a single-case test with a detail question and a gist question after 10-30 s |
| Lower effort or fatigue | **Not claimed** |
| Tab sound on a real call or video | **Not yet checked** on a physical device |
