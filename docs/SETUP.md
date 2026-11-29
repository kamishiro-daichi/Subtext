# Owner setup and release

Use Node.js 22.12+ or Node.js 24 LTS. Firebase stays on Spark and Cloudflare stays on the free plan. If a console step asks for a billing account or card, stop there and leave cloud inference off.

## Verify the unconfigured app

```sh
npm ci
npm run build
npm test
npx playwright install chromium
npm run e2e
npm run evaluate:check
npm run check:english
npm run dev
```

Open the localhost URL shown by Vite. The development server displays the missing-configuration message. The source button reads **AI off** while AI is unavailable.

1. Open a fresh browser profile. Start appears immediately in its preferred language, with an English phrase and its possible meaning. Change the interface language under **More** and set the language people will speak. When recognition is unavailable, **Read a message** is the main action; **Try a recorded one** stays one tap below it. Tap **Start a conversation** to see the reason. In **Read a message**, **Try an example** fills a fictional message and reads it at once.
2. Select **Try a recorded one** and begin the Everyday conversation. Watch the last two lines above the divider and the cards below. Tap a reply when addressed. Use **What was that?** on a difficult line, open **Still lost** and read the question offered. After confirming a repair, continue to the memo. **Check yourself** is optional. **Everything said** opens the full ledger during conversation.
3. Choose **Keep** on a memo and open it in **Records**. Edit the title, tick a **For you** item and reload to verify persistence. Try **Copy as text** and **Show what was said**. From Start’s **More**, open the fictional demo to compare the listeners, or **Read a message** to work with fictional text locally. In a saved record or demo, open a term and reveal its next hint or meaning.
4. In **Settings**, change **Text size** to **Large**, save and reload. Check that the setting carries over to Live and Records. Use `npm run build` and `npm run preview` to verify offline behavior with the production service worker. With a fresh English-only profile, check that Cache Storage omits both BIZ UDPGothic fonts. Select Japanese for either language while online, wait until both fonts appear in Cache Storage, then disconnect and reload.

Use the real-device checklist below to verify the microphone, Nano and the deployed cloud route. [Implementation and verification checklist](STATUS.md)

## Create the Firebase project

1. Create a Firebase project on **Spark** and leave Google Analytics disabled. In **Project settings → Your apps**, register a Web app. Copy its SDK config locally. The app requires `apiKey`, `projectId` and `appId`. Firebase Hosting is unnecessary.
2. In Firebase Console, open **Firebase AI Logic** and choose **Gemini Developer API**. Finish the setup on Spark. Use the Firebase Web config on the client. Keep any Gemini Developer API key that Firebase provisions in the project. [Firebase AI Logic setup](https://firebase.google.com/docs/ai-logic/get-started?api=dev&platform=web)
3. In Google Cloud Console, restrict the Firebase Web API key to the app's HTTPS `workers.dev` origin under **Websites**. Use the hostname and its path wildcard, for example `https://subtext.example.workers.dev` and `https://subtext.example.workers.dev/*`. Under **API restrictions**, allow Firebase AI Logic (`firebasevertexai.googleapis.com`), App Check (`firebaseappcheck.googleapis.com`), Remote Config (`firebaseremoteconfig.googleapis.com`) and Firebase Installations (`firebaseinstallations.googleapis.com`). Leave the Gemini Developer API out of this client key's allowlist. [Firebase API key restrictions](https://firebase.google.com/docs/projects/api-keys)
4. In Google Cloud Console, go to **Firebase AI Logic API → Manage → Quotas & System Limits**. Find the per-user generate-content quota for the regions your project uses and set it to about 5 requests per minute. The separate Gemini Developer API free-tier quota can still return 429. [Firebase AI Logic rate limits](https://firebase.google.com/docs/ai-logic/quotas#per-user-rate-limits)

## Register App Check

1. In the same Google Cloud project, open **reCAPTCHA** (also listed as **Fraud Defense**). Enable the API if prompted and create a **Web, score-based** key on the free Essentials tier. Enter the app's `workers.dev` hostname. Leave the checkbox challenge off and keep the production key's domain list free of localhost. [App Check with reCAPTCHA Enterprise](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider)
2. In **Firebase Console → App Check → Apps**, register the Web app with the **reCAPTCHA Enterprise** provider and paste the site key. In **App Check → APIs**, enforce protection for **Firebase AI Logic**. The app requests limited-use tokens. [Firebase AI Logic App Check](https://firebase.google.com/docs/ai-logic/app-check)
3. Use the separate [day-1 checks](../tools/day1-checks/README.md) for a localhost debug-token test. The SDK shows the token in the local browser console when debug mode is enabled there. Register it in **App Check → Apps → Manage debug tokens**, reload and retry. Keep the token out of files, issues, screenshots, shared logs and submission materials. Revoke it when finished. The PWA uses its registered Web provider on an authorized HTTPS origin. [Web App Check debug provider](https://firebase.google.com/docs/app-check/web/debug-provider)

## Publish the Remote Config parameters

In **Firebase Console → Remote Config**, create and publish these parameters.

| Parameter | Type | Initial value |
| --- | --- | --- |
| `cloud_enabled` | Boolean | `false` |
| `cloud_model` | String | `gemini-3.5-flash-lite` |

Confirm that the pinned model is eligible for the Gemini Developer API free tier in your project before enabling cloud. Keep `cloud_enabled=false` if the preferred model or App Check would require paid resources. Publish `true` when ready to test cloud, then publish `false` and verify the next configuration fetch disables cloud again. Re-enable only for the intended release. [Firebase AI Logic models](https://firebase.google.com/docs/ai-logic/models) · [Remote Config console](https://firebase.google.com/docs/remote-config/get-started?platform=web)

## Configure local development

```sh
cp .env.example .env.local
```

Fill `.env.local` with `VITE_FIREBASE_CONFIG` (one line of JSON) and `VITE_RECAPTCHA_ENTERPRISE_KEY`, then start Vite with `npm run dev`. Restart Vite when these values change. Vite embeds client configuration in output, so limit it to the Firebase Web config and reCAPTCHA site key. Never add a Gemini API key, Cloudflare token or an App Check debug token to a `VITE_` variable.

## Prepare the Cloudflare release

1. Sign in to the Cloudflare Free account and set up its `workers.dev` subdomain. The Wrangler config serves `dist/` through Workers static assets and names the app `subtext`. Set both the site key's allowed hostname and the Firebase API key's HTTPS referrer restriction to the hostname you will release. [Cloudflare Workers static assets](https://developers.cloudflare.com/workers/static-assets/)
2. For local Wrangler account checks, run these commands from the repository.

   ```sh
   npx wrangler login
   npx wrangler whoami
   ```

3. For a public release, protect `main` with required pull-request review and required build, test and evaluation checks. Enable two-factor authentication on the accounts that can release. Run the repository's deployment workflow from the protected branch. Set the following secrets in the GitHub environment named `production`. Limit the Cloudflare token to the target account and Workers script deployment. [GitHub protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) · [Cloudflare API tokens](https://developers.cloudflare.com/fundamentals/api/get-started/create-token/)
4. The underlying command is `npm run deploy`, which builds the app and uploads its static assets. Run it through CI for the public release. Firebase Web configuration and the reCAPTCHA site key are needed at build time. Production uses the registered Web provider.

| GitHub production environment secret | Contents |
| --- | --- |
| `VITE_FIREBASE_CONFIG` | Firebase Web config JSON |
| `VITE_RECAPTCHA_ENTERPRISE_KEY` | reCAPTCHA Enterprise Web site key |
| `CLOUDFLARE_ACCOUNT_ID` | Target Cloudflare account ID |
| `CLOUDFLARE_API_TOKEN` | Scoped deployment token |

## Verify the release on real devices

Use the deployed HTTPS URL for the PWA checks. Use fictional sentences from the demo or evaluation corpus when testing the microphone. Before each check, clear the browser console so any error belongs to that run. Keep a short result for each step with the device and Chrome version, conversation language, pass or fail, the visible badge and reason, and any relevant console error. Record only the error name, status code, CSP directive, or a short redacted message. Omit keys, tokens, project and installation IDs, URL query strings, people’s names, and spoken or pasted text. Leave full console exports and network captures out of shared reports.

1. **PC Chrome · 20-minute microphone run in meeting mode.** On a PC with desktop Chrome, open the deployed PWA and choose the conversation language. If Start offers **Install language pack**, install it first. Select **Start a conversation**, show and confirm the participant notice, and allow access to the microphone. Keep this meeting open for 20 minutes. Speak distinct fictional requests near the beginning, after a quiet pause, and around minute 20. Wait for each sentence to finish. Try **Pause** and **Resume** and check the browser’s microphone indicator. If screen wake lock is supported, keep the meeting visible through the device’s normal sleep timeout while listening. Open **What was that?** within 30 seconds of the last sentence, then stop, read the memo and choose **Keep**.

   **Pass.** New pins appear after the quiet pause and around minute 20. Interim speech appears in the one-line caption and clears when paused. The state changes to **Paused**, the browser’s microphone indicator goes off, and recognition returns after **Resume**. With a supported wake lock, the screen stays awake while listening. If recognition stops while the tab is hidden, returning to it shows the times of the gap. The last sentence is available in the rewind, and the memo contains the relevant agreements after listening stops. **Keep** makes the record available locally. The badge reads **On-device AI** when an AI adjustment is accepted, or **AI off**. Check English and Japanese separately if both will be shown.

   **If it fails.** Stop the mic and note the elapsed time, the last time a new pin appeared, the badge or disabled reason, and any sanitized console error such as a microphone permission error. Note which caption, pause or wake-lock check failed. Use the separate day-1 tool to check language-pack availability with **Check availability** or to measure final results and automatic restarts. The PWA does not display restart counts. Use the fictional demo if local speech is unavailable. Tab audio requires a separate passing day-1 test with `start(track)` and `processLocally`. [Day-1 tool](../tools/day1-checks/README.md)

2. **PC Chrome · first Gemini Nano download.** On a supported desktop Chrome installation where Nano has yet to download, use an unmetered connection. With the Firebase Web config set, choose a conversation language and select **Settings → Set up the on-device AI model**. Wait for Chrome to finish and return to Start. Run **Play the demo meeting** with `cloud_enabled=false` and watch the first pin before opening **What was that?**. [Chrome built-in AI requirements](https://developer.chrome.com/docs/ai/prompt-api#review-the-hardware-requirements)

   **Pass.** Settings reports **The on-device model is ready.** and a verified demo result shows **On-device AI**. Record the time to readiness. If Nano was already present, record the demo result and mark the first download as untested.

   **If it fails.** Record the setup status, the demo badge, and any sanitized console error. **AI off** is the expected fallback while the model is unavailable or no AI output passes verification. Keep the cloud switch off for this check.

3. **PC Chrome · airplane mode.** Load the deployed PWA online and wait for its service worker to become active. Keep the same browser profile. If you are eligible for cloud testing, publish `cloud_enabled=true` and wait for Settings to show **Cloud AI is available for eligible uses.** Record that online baseline. Turn on airplane mode and verify Wi-Fi is off. On a PC without airplane mode, disconnect both Wi-Fi and Ethernet. Reload the same URL and start a new demo. Open **What was that?**, stop and choose **Keep** on the memo.

   **Pass.** The cached app loads, produces pins, displays the rewind, and saves a local record. The badge shows **On-device AI** if a ready Nano model returns an accepted result, or **AI off** when no result is accepted. **Cloud AI** never appears in the new session.

   **If it fails.** Record whether the page loaded, which action stopped working, the badge, and any sanitized network or service-worker error. Reconnect and confirm the service worker is active before retesting an offline load. If **Cloud AI** appears in the fresh offline session, leave public cloud disabled until the result is understood.

4. **Android Chrome · cloud demo and meeting availability.** On an Android phone without Nano, open the deployed PWA while online. With `cloud_enabled=true` published, confirm the 18+ and region answers only if both are true. On Start, tap **Start a conversation** and check the availability message if recognition is missing. Select **Play the demo meeting** and leave **Alex** selected while checking the source of a plain restatement. Then select **You** and open **What was that?** to verify the private route separately.

   **Pass.** When the phone lacks on-device speech recognition for the chosen language, tapping **Start a conversation** shows one short reason, and **Read a message** is the primary action. If the phone supports recognition but needs a pack, it asks for the on-device language pack. The demo starts without requesting mic permission. A verified cloud restatement for Alex shows **Cloud AI** on the line and in the source badge. After switching to **You**, the rewind on a phone without Nano shows **AI off**. The console has no enforced CSP violations during the demo. If local recognition is installed and available, record that capability and mark the disabled state as untested on that phone.

   **If it fails.** Record the exact on-screen reason, the badge, and a sanitized console error if available. With a **AI off** result, check the published Remote Config values, age and region settings, connection, App Check registration, HTTPS referrer restriction, and any CSP, 403 or 429 error. The fictional demo should still show rules-based pins. Leave meeting mode off on a phone that cannot recognize speech locally.

5. **Cloud gate regression.** Start a fresh demo after clearing either eligibility confirmation, then repeat with eligible settings after publishing `cloud_enabled=false` and allowing the next config fetch.

   **Pass.** No new demo shows **Cloud AI**.

   **If it fails.** Record the published switch, which confirmation was unchecked, the badge, and the sanitized console error. Keep cloud disabled pending review.

6. **Android Chrome · question alert and installed PWA.** On a phone that supports vibration, start the fictional demo and wait for its first question addressed to you. Select Japanese in Settings, install the PWA, open it once online, and then reopen it from the home screen in airplane mode.

   **Pass.** The first question gives one short vibration when permitted by the phone and stays pinned until **Got it**. The installed PWA opens offline, renders Japanese and runs the demo with a local source badge.

   **If it fails.** Record the Android and Chrome versions, vibration settings, whether the question appeared, the badge and any sanitized service-worker error.

7. **Desktop Chrome · practice voices, spoken answers and recap.** Choose **Try a recorded one** with the device sound on and select **Everyday: Weekend plans**. Repeat with **Work: Team meeting**. When a fictional colleague addresses you, select **Answer out loud** and give a short fictional reply. Listen through to the memo. Select **Check yourself** to try the optional questions. On a supported desktop with verified Nano, open help for a difficult line and check the source of any accepted plain restatement.

   **Pass.** The fictional speakers use local voices. The microphone opens only for an explicit answer, closes on a final result or within eight seconds, and stays closed while a voice speaks. A recognized reply resumes the conversation. An unrecognized answer can be followed by a tap. In the optional check, picking an option marks the answer and gives a reason. A verified local result shows **On-device AI**. Without accepted AI output, check **AI off**.

   **If it fails.** Record the available voice names and whether each is local, the step that stopped working, the AI badge and any sanitized console error. The no-voice fallback shows timed captions. Without on-device recognition, use the displayed replies and checkpoint choices. Leave cloud disabled while investigating any unexpected transmission.

8. **Android Chrome · consent and plain restatement.** On the configured eligible phone without Nano, start a new English practice. Open the recorded conversation’s cloud consent sheet. Review eligibility and confirm only when eligible. Allow cloud AI for that practice. Open help on a dense or corrected fictional line. If more help is needed to produce a plain restatement, choose **Help → More** in Settings before the next attempt. Repeat in a fresh practice with **Keep practice on this device**.

   **Pass.** A verified H3 restatement in the consented run shows **Cloud AI** on the line and in the badge. **What was sent** shows the exact fixed group of original fictional lines and the generic system instruction. The listener model, chosen name and spoken answers stay on the phone. Without consent, the equivalent run uses **AI off**. H0 through H2 provide ledger help with no model call.

   **If it fails.** Note the badge, consent state, whether plain restatement appeared, and any sanitized console error. A denied request, quota error or failed intent check leaves the rules restatement usable. Record an unverified cloud run as pending when there is no accepted result.

## Run the listening twin pilot

1. Use a supported desktop Chrome profile and enable listening help. A fresh profile gives a clean baseline. If you use an existing one, record that it already had history. Open **What went well** and **How you listen** to note the baseline.
2. Complete three real listening sessions. Tell the participants and obtain agreement before starting a meeting. Use **What was that?**, **Still lost** and a repair phrase when helpful. After stopping, add a note only if you want to keep it locally. Record the source of any accepted AI restatement.
3. After each session, open **What went well** and write down how many lines of the fixed practice set would receive help now and how many would receive it at the reference snapshot. Only compare with a snapshot at least seven days old. Before then, record the comparison as pending. Sessions on the same day share a daily snapshot.
4. Open **How you listen** and count firm statements. Include firm strengths and keep early guesses out of the count. If there are none, record zero. Where helpful, use **Export as JSON** to verify that the local posterior and daily snapshots are present. Keep that export on the device.
5. Add the two fading-help counts and the firm-statement count after each session to the README pilot table. Share aggregate observations only. Keep participant names, speech, private notes and exports out of the repository and the submission. A single listener's pilot describes their experience.

## Five-second screen check

Ask three people who use American English as a second language to try this individually. Prepare five screens populated only with the bundled fictional conversation. Use the language and viewport the person would normally choose. Do not collect their name, voice or conversation history.

1. Before showing any screen, explain that you are testing the interface. Avoid naming the app action you expect.
2. Show one screen for five seconds. Hide it and ask exactly “What can you do here?” Record their answer in a few anonymous words. Repeat for each screen. Change the order for each person.
3. Score an answer as correct when it conveys the action in the second column, using the participant’s own wording. The screen passes when at least two of three people identify it. Leave the result blank until tested.
4. If a screen misses the threshold, use the answers to identify the confusing word or control. Record the next run separately.

| Screen | Expected action | Person A | Person B | Person C | Correct / 3 | Result |
| --- | --- | --- | --- | --- | --- | --- |
| Start | Start a conversation or try a recorded one | | | | | |
| Conversation with three cards | Find the current detail or ask about a missed line | | | | | |
| Conversation memo | Review agreements and keep or delete them | | | | | |
| Explanation open | Understand a difficult expression or ask for more help | | | | | |
| Repair line | Ask the suggested question and confirm whether it helped | | | | | |

## Prepare the submission

- For the speech evaluation, run every sentence in the current authored fictional corpus through on-device recognition and preserve the final text. Run the independent corpus separately and regenerate the tables from the results for each corpus. [Evaluation protocol](../data/eval/README.md)
- Record up to three minutes in English. Open on a real conversation with consenting participants, show a time changing, **What was that?** and a repair line, then end on the memo. Show actual Firebase AI Logic on-device and cloud results with their source labels after verifying those routes. Describe the real evaluation results and limitations. [Video script and shot list](VIDEO.md)
- Submit for Web (Chrome) with the public source repository, an accessible test URL, the video and the English description. The deadline is **November 30, 2026 at 14:00 PST (December 1 at 07:00 JST)**. [Devpost draft](DEVPOST.md) · [Official contest rules](https://firebasehybridaihackathon.devpost.com/rules)
