# Day-1 checks

A one-page app that measures whether this device and browser can run the design in `docs/SPEC.md`. Run it before building features, on the development laptop and on an Android phone.

```
cd tools/day1-checks
npm ci
cp .env.example .env.local   # fill in the Firebase config and reCAPTCHA Enterprise key
npm run dev                  # http://localhost:5173
npm run deploy               # public URL on workers.dev (needs `npx wrangler login` once)
```

| Check | Pass when | If it fails |
|---|---|---|
| On-device speech (20 min) | Keeps running with `processLocally`, restarts on its own | Submit in English only; show Japanese with the scripted demo |
| Tab audio + on-device | A shared tab's audio yields at least one sentence | State "in-person meetings only" |
| Nano structured output (JA) | 8 of 10 sentences return valid JSON | Simplify the schema to kind + evidence |
| App Check without billing | A cloud call succeeds from the public URL | Submit with the debug-token setup; rely on the video |
| Free-tier model ×10 | No 429 | Try `gemini-3.1-flash-lite` |
| `PREFER_ON_DEVICE` fallback | Badge is `in_cloud` on a phone, `on_device` on the laptop | Route by hand |
| `ONLY_ON_DEVICE` leak | (informational) | Expected to leak where `LanguageModel` is missing; the app guards before calling |
| CSP | 0 enforced violations on the public URL | Add the reported origin to `public/_headers` |

Press "Copy results (JSON)" and keep the output in `docs/day1-results/<device>.json`. The copy contains counts and settings only, never transcript text.

Sections 1–3 work without Firebase. Section 4 needs `.env.local`. Section 5 needs the deployed URL, because the dev server does not send the headers.
