# Button

Every pressable control is a pill. One `marker` button per screen, for the thing the screen is for.

**Variants**

| Variant | Use when | Look |
|---|---|---|
| primary | The one main action: "Start a conversation", "What was that?", "Back to live". | `marker` fill, `ink` text |
| outline | Secondary actions on `surface`: "Delete". | `ink` outline, `wash` on hover |
| ink | Confirming something to keep: "Keep". | `ink` fill, `surface` text |
| light | The positive answer on `deep`: "Got it". | `on-deep` fill, `deep` text |
| outline on deep | Secondary actions on `deep`: "Still lost", "Pause", "End". | `mist` outline, `on-deep` text |
| link | Navigation that is not an action: "Everything said", "More". | underlined, no outline |

**Sizes:** default (`target-min`, 44px); big (`control-big`, 64px, 22px label) for Start; action (`action-bar`, 68px, full width) for the bar at the bottom of the live screen.

**The consumer provides** the label (three words at most, saying what happens) and the variant. Use a real `<button>` for actions and `<a>` for navigation.

**States:** hover as in the table; disabled has a `rule` outline and `quiet` text; focus is a 3px ring, `ink` on `surface` and `marker` on `deep`.

| Do | Don't |
|---|---|
| Keep the same name through the flow ("Keep" makes "Kept"). | Mix square and round buttons on one screen. |
| Put Pause and End beside "Everything said". | Use `marker` for more than one button. |
