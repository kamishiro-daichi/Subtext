# Checks

Results of the M3 checks (`docs/MILESTONES.md`). Each entry says what was run, on what, and what it means for the product.

## Processing speed (THEORY H6), 2026-11-25

`python3 tools/persona-sim/speed_sim.py`: 150 simulated listeners per speed, six 30-line conversations each, alternating calm stretches (8 s between lines) and dense ones (3 s). Measured on dense lines.

| True clearing time | Fixed T = 20 s: error / under-help | Learned T | Told T (setup pick, right 70% of the time) | Weight on the true T after six conversations (prior 0.20) |
|---|---|---|---|---|
| Fast (8 s) | 0.074 / 36% | 0.075 / 36% | 0.075 / 35% | 0.19 |
| Average (20 s) | 0.093 / 22% | 0.093 / 21% | 0.093 / 21% | 0.18 |
| Slow (45 s) | 0.135 / 7% | 0.130 / 7% | 0.128 / 7% | 0.49 |

What it means:

- Individual speed is real in the model's terms: with one clearing time for everyone, prediction error for slow listeners is about 1.8 times that for fast ones.
- Presses and silences carry too little information to learn speed in six conversations, except partly for slow listeners. A setup pick helps a little.
- Under-help is high for every speed because many misses are not predictable from load at all; that is what "What was that?" is for.
- Decision: keep one clearing time in this version. After the hackathon, identify speed directly by playing practice rounds at two speech rates (a controlled contrast), then re-run this check.

## Engineering checks and design tokens, 2026-11-26

Run locally on `main` with Chrome for Testing 153 (`CHROME_BIN`), the same steps as `.github/workflows/ci.yml`.

| Check | Result |
|---|---|
| `npm run build` (strict TypeScript, now with `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`) | Pass |
| `npm test` | 69 files, 574 tests pass |
| `npm run e2e` (desktop 1280×800 and phone 390×844) | 34 pass |
| `node tools/check-live-layout.mjs` | Pass: en desktop 5 rows fully visible, ja phone 3 |
| `npm run evaluate:check` | Pass, precision unchanged |
| `npm run check:english` | Pass |
| `npm run check:tokens` (new) | Pass |

Design tokens (`docs/REVIEW_DS.md` steps 1 to 3 and 8). `tools/check-tokens.mjs` counts values in `src/**/*.css` that bypass the tokens and fails CI when a count rises above `tools/token-baseline.json`.

| Category | Before | After |
|---|---|---|
| Colour outside `:root` | 18 | 0 |
| Font size that is not a `--t-*` token | 42 | 0 |
| Radius that is not a radius token | 12 | 0 |
| Spacing that is not `--space-*` or `--gutter` | 307 | 307 (step 4, next) |

Found and fixed:

- On a phone, a long line for you ran under the action bar: glance values were always 54 px. Values now follow the GlanceCard variants (figures at `--t-glance`, words at `--t-glance-text`). `e2e/glance-fit.e2e.ts` failed on the phone project before the fix and passes after it.
- In the Japanese interface, English memo values were set in the Japanese face and not marked as English for screen readers (WCAG 3.1.2). They now carry the conversation language.
- Marking a brought-back task as done removed the card even when saving failed. The card now stays and the storage error is shown.

Screenshots of Start, the live demo and the memo at 390×844 in both languages were reviewed by eye: no clipped text, buttons are pills as the design system says, English inside the Japanese interface uses the Latin face.

## Release checks, 2026-11-27

Deployed to https://subtext.subtext-hack.workers.dev (Cloudflare Workers static assets) with the Firebase Web config and the App Check site key. Firebase stays on Spark; reCAPTCHA runs in the free Essentials tier.

| Check | Result |
|---|---|
| Unit tests | 579 pass |
| End-to-end (desktop and phone) | 34 pass |
| Live layout density, evaluation tables, English-first, design tokens | Pass |
| Spacing values outside the tokens | 307 → 168 (exact matches replaced; the rest sit between steps) |
| Owner's desktop Chrome: on-device model setup | "The on-device model is ready." |
| Owner's desktop Chrome: on-device speech, Gemini Nano result shown with its badge | Pending on the owner's device |
| Phone: cloud practice result with its badge | Pending on the owner's device |

Changes found by using the app: Start now leads with real use (live conversation, or Read a message on any browser) instead of a recorded conversation, Read a message has a fictional example, and a written correction of a day now revises the request it names.

