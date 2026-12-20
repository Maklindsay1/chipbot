# Play Store and App Store pack

ChipBot is a web app. Two ways to ship it to a phone store:

1. **Trusted Web Activity (TWA)** — a thin Android shell that opens the live site
   full screen. Smallest package, one code base, updates are instant.
2. **Capacitor wrap** — a native shell you can extend later (push, file picker,
   app shortcuts). More work, more control.

Both need a public HTTPS address for the app. Pick one, for example
`https://app.your-domain.com`.

## What this build already has

- Web app manifest at `/manifest.webmanifest` (name, icons, display standalone).
- Service worker so the shell opens offline.
- Icons: `/icon-192.png`, `/icon-512.png`, `/icon-maskable.png`, `/icon.svg`.
- Public privacy page at `/privacy` (stores require a public URL).
- Account deletion inside the app (Google Play data deletion policy).
- Account export as JSON, approval history as CSV.
- Microphone use is user started, with a clear button and a stop control.
- No ads, no analytics, no third-party trackers.

## Trusted Web Activity steps

1. Install the helper: `npm i -g @bubblewrap/cli`.
2. Make a project:
   ```bash
   bubblewrap init --manifest https://app.your-domain.com/manifest.webmanifest
   ```
3. Answer the prompts. Use package id `com.yourcompany.chipbot`, version 1,
   display mode `standalone`, orientation `portrait`.
4. Add the microphone permission to `app/src/main/AndroidManifest.xml`:
   ```xml
   <uses-permission android:name="android.permission.RECORD_AUDIO" />
   ```
5. Sign the app and keep the keystore file safe. Losing it means you cannot
   update the listing. Build:
   ```bash
   bubblewrap build
   ```
6. Link the app to the site, so the browser bar never shows. Bubblewrap prints a
   SHA-256 fingerprint. Put it in `public/.well-known/assetlinks.json`:
   ```json
   [
     {
       "relation": ["delegate_permission/common.handle_all_urls"],
       "target": {
         "namespace": "android_app",
         "package_name": "com.yourcompany.chipbot",
         "sha256_cert_fingerprints": ["AA:BB:...:FF"]
       }
     }
   ]
   ```
   Deploy, then check `https://app.your-domain.com/.well-known/assetlinks.json`
   is served as JSON. Without this file the app opens with a browser bar.
7. Upload the `.aab` from `bubblewrap build` in Play Console.

## Play Console answers (Data safety)

| Question | Answer |
| --- | --- |
| Does the app collect data? | Yes |
| Personal info | Email address, name. Purpose: account management. Collected, not shared. |
| Messages | Chat messages. Purpose: app function. Collected, not shared. |
| Files and docs | Files a user uploads or a bot writes. App function. Collected, not shared. |
| Audio | Voice input. Processed by the browser speech service or the server's speech-to-text provider. Not stored. |
| App activity | Approvals and task history. App function. Collected, not shared. |
| Data is encrypted in transit | Yes (HTTPS). |
| Users can request deletion | Yes. In app: Settings, Account, Delete account. Also `Settings → Account → Download my data`. |
| Data shared with third parties | Only the AI model provider that answers the request, and Google when the user connects Gmail. Say this in the listing. |

Play also asks for a **privacy policy URL**: use `https://app.your-domain.com/privacy`.

## Listing text (short)

> ChipBot gives you AI teammates with their own computer. Give a bot a name and a
> job. It plans, browses, writes files and runs commands in its own Linux box, and
> asks for your approval before it sends mail or posts anywhere. Free plan: one
> bot, three routines, 50 messages a day.

Keywords: AI assistant, automation, task bot, routines, email assistant.

## Store assets you still need to make

- 512x512 icon (done) and a 1024x500 feature graphic.
- At least 2 phone screenshots (1080x1920 or larger). Good picks: office page,
  a bot working with an approval card, the tasks pane.
- Short description (80 characters) and full description (4000 characters).

## Before you submit

- Set `CHIPBOT_URL` to the public address, so links in email and Google sign-in
  point to the right host.
- Set `CHIPBOT_SECRET` to a long random value and keep it out of git.
- Turn on email (`RESEND_API_KEY`) or password reset will be unavailable, and
  say so in the listing if you leave it off.
- Run `npm run evals` once with a real model key. Fix any failing check first.
- Test the mic on a real phone with the store build, not only in a browser.
- Check that Delete account really removes the data on your production server.

## App Store (iOS) notes

Apple does not accept a plain website wrapper. Use Capacitor and add at least
native value (push notifications, share sheet, offline drafts). `NSMicrophoneUsageDescription`
must explain the mic in one sentence: "ChipBot uses the microphone so you can
talk to your bot instead of typing."
