# GlanceCard

One thing that matters right now, large enough to read at arm's length, below the waterline. At most three on screen.

**Variants**

| Variant | Use when | Value style |
|---|---|---|
| changed | A time, date, amount or condition changed in the last 60 seconds. | `t-glance` on `marker`, the previous value struck through in `mist` below it |
| figure | A time, date or amount. | `t-glance`, unit at 20px |
| words | Something asked of you, or what someone probably meant. | `t-glance-text` |

**The consumer provides** a short label (one or two words: "Changed", "Money", "For you"), the value, an optional unit, and for changed the previous value.

**Order:** changed first, then something asked of you, then figures, then phrases. When the explanation opens, only a changed card stays, without its previous value.

**Accessibility:** label and value are one group read as "Changed: 7:30 p.m., was 7:00 p.m."; the change is announced once. Meaning never depends on the yellow alone: the label says "Changed".

| Do | Don't |
|---|---|
| Keep labels to two words. | Put a sentence in the value. |
| Use `t-glance-text` for words. | Set words at 54px; they wrap and push figures away. |
