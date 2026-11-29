# SourceBadge

The one place a screen says where AI ran: "AI off", "On-device AI" or "Cloud AI". It opens a dialog that explains the three states.

**States**

| State | Words | Look |
|---|---|---|
| off | AI off | `surface` fill, `ink` outline |
| on_device | On-device AI | `ink` fill, `surface` text |
| in_cloud | Cloud AI | `marker` fill, `ink` text |

**The consumer provides** the current source from `response.inferenceSource`, or off. Lines written by Gemini also carry the same two words beside them; nothing else repeats the label.

**The recording dot** (`pen`, 10px) sits before "Listening" in the same bar.

**Accessibility:** a `<button>` at least 44px tall; the words, not the colour, carry the state.
