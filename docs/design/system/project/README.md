Subtext helps people follow a fast conversation in a second language. During a conversation a person can only glance at the phone, so every screen is built to be seen, not read: what was said sits above a line, what it means sits below it, and there is one thing to press.

## Content fundamentals

- Write to the listener as "you". Sentence case everywhere. No contractions, no exclamation marks, no emoji.
- Sentences of 15 words or fewer, in the active voice. Buttons of three words or fewer that say what happens: "What was that?", "Got it", "Still lost", "Keep", "Delete", "Start a conversation".
- A headline states the point, not the topic: "Catch what they really mean.", "You caught the time change." Never "Your listening summary".
- Quotation marks only around words someone said or will say: “I'll see if I can make it.”, “So you might not make it?”. Never for emphasis.
- Name each label once on a screen. Where AI ran is shown once, in the source badge. No instructions on working screens; a hint appears once, next to the control it explains.
- Explain expressions, never people. Never write where a speaker might be from, their accent, dialect or group.
- Keep units together with a no-break space: "7:30 p.m.", "4 of 6", "$25 each".
- Japanese copy uses BIZ UDPGothic, line height 1.65 (`t-body-ja`), and breaks at phrase boundaries (`word-break: auto-phrase` with `lang="ja"`).

## Visual foundations

**The waterline.** Every conversation screen is split by the `Waterline` shape: `surface` above for what people said (`SaidLines`), `deep` below for what it means and what matters (`GlanceCard`, `Explanation`). Start uses the same split for its sample. Nothing else divides a screen into colour fields.

**Colour.** Text on `surface` is `ink`, secondary text `quiet`. Text on `deep` and `deep-2` is `on-deep`, secondary text `mist`. `marker` means two things only: a value that just changed, and the one primary action on a screen; text on it is always `ink`. `pen` is the strike line through a previous value and the recording dot. `rule` is a decorative hairline on `surface`; between glance cards on `deep` the hairline is `deep-2`. Do not add colours: no gradients, no tints of marker, no grey off the palette.

**Type.** One family, Atkinson Hyperlegible (`sans`), with BIZ UDPGothic for Japanese (`ja`). Figures below the line are `t-glance` (54px) with tabular numerals; words below the line are `t-glance-text` (30px), never 54px. The usual meaning of a phrase is `t-meaning`. The newest said line is `t-pin`, the older one `t-meta` in `quiet`. `t-hero` appears once, on Start.

**Spacing.** Use the `space-*` steps and `gutter` for side margins; nothing between steps. A glance card has `space-5` above and below; a memo row `space-4`.

**Shape.** Things you press are pills (`radius-pill`): primary, outline, light, ink and small controls such as Pause, End and the source badge. Things that mark text are square (`radius-none`): the marker behind a changed value, glance cards, panels. Fields use `radius-mark`. No side rules on blocks, no cards with a coloured left border.

**Depth and motion.** No shadows. The waterline is the only depth. One motion: when a value changes, the old value settles down struck through in 220 ms (ease-out); with `prefers-reduced-motion: reduce` it does not move.

**States.** Outline buttons on `surface` fill with `wash` on hover; marker fills turn `marker-press`; outline buttons on `deep` fill with `surface` and turn `ink`. Disabled: `rule` border, `quiet` text. Focus: a 3px solid ring, 3px away, in `ink` on `surface` and in `marker` on `deep` and `deep-2`.

**Size and layout.** Anything pressed is at least `target-min` (44px) in both directions, except a phrase link inside a sentence; the row then has a full-size control for the same action. The main actions on Start are `control-big`; "What was that?" is `action-bar` and spans the width. Live content stops at `live-measure`, the memo at `memo-measure`.

**Contrast.** Every text pair above meets 4.5:1: `ink` on `surface` 16.1, `quiet` on `surface` 6.6, `on-deep` on `deep` 12.3, `mist` on `deep` 6.6 and on `deep-2` 5.1, `ink` on `marker` 13.5, `pen` on `surface` 5.4.

## Iconography

Subtext uses words, not icons. The only glyph is the recording dot: a 10px `pen` circle before "Listening". The only shape is the waterline. There is no logo; the name is set in `sans` at 700 in `ink`.

## Not synced

Fluid sizes (`clamp()`) are recorded at their largest value; their usage notes give the full expression. BIZ UDPGothic is self-hosted in the app (`public/fonts`, 2.2 MB per weight) and not stored here; it is also available from Google Fonts. Components are static renditions written by hand from `src/ui/live-glance.css`, `src/ui/conversation-memo.css`, `src/ui/waterline.ts` and `src/style.css`; there is no component bundle. Font licences: `licenses/`.
