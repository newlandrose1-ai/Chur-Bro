# Kōrero Notes — Release Checklist

## 1. Environment Variables

Configure these environment variables on the server before deploying (keep secrets strictly server-side; never expose them in `VITE_*` client variables):

| Variable | Required | Description | Default |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Yes | Server-side API key used by `/api/transcribe`, `/api/polish`, and `/api/merge`. Injected automatically in AI Studio via Secrets. | — |
| `GEMINI_LANGUAGE_CODES` | No | Comma-separated or JSON array of BCP-47 language codes passed to `transcription_config.language_codes`. | `en-AU` |
| `GEMINI_CUSTOM_VOCABULARY` | No | JSON array of up to 1,000 NZ place names, Māori words, and Kiwi terms passed to `transcription_config.custom_vocabulary`. | Built-in NZ vocabulary list |
| `NEXT_PUBLIC_ENABLE_LAB` | No | Set to `"true"` to enable the hidden internal `/lab` accuracy benchmark route and `/api/lab/*` endpoints. | Disabled (`false`) |
| `PORT` | No | HTTP port for the Express server. | `3000` |

Example `.env` / AI Studio Secrets values:

```env
GEMINI_API_KEY="your-server-side-key"
GEMINI_LANGUAGE_CODES="en-AU"
GEMINI_CUSTOM_VOCABULARY='["Aotearoa","Whangārei","Taupō","Ōtautahi","Tāmaki Makaurau","Pōneke","kia ora","whānau","mahi","kōrero"]'
```

---

## 2. How to Deploy from AI Studio

1. Verify `GEMINI_API_KEY` (and optional `GEMINI_LANGUAGE_CODES` / `GEMINI_CUSTOM_VOCABULARY`) are configured in the AI Studio **Secrets** / environment panel.
2. Run type-checking and production build locally or in CI:
   - `npm run lint` (`tsc --noEmit`)
   - `npm run build` (`vite build`)
3. Confirm the start command in `package.json` is `"start": "node server.ts"` (Node 22+) and `npm run build` completes cleanly.
4. Click **Publish / Deploy to Cloud Run** in Google AI Studio. Cloud Run builds `dist/` and starts `server.ts` on port `3000` with HTTPS enabled (required for `MediaRecorder` microphone access and Service Worker registration).
5. Confirm `GET /` returns `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Content-Security-Policy` headers, and that `/api/transcribe`, `/api/polish`, and `/api/merge` return HTTP `405` on `GET`.

---

## 3. How to Test on Android and iPhone

### Android (Chrome)
1. Open the deployed HTTPS URL in Chrome on Android.
2. Confirm the custom **Install Kōrero Notes** card appears at the top of the Notes list (or open **Settings → Install app**) and tap **Install app** (`beforeinstallprompt`).
3. Launch the installed app from the home screen; verify the install card hides and standalone display mode is active.
4. Long-press the app icon to test the **New voice note** shortcut to `/record`.
5. Turn on **Airplane mode**, record a short note, tap Stop, and verify `"1 note waiting to transcribe."` appears and the audio draft remains in IndexedDB.
6. Turn off Airplane mode and verify the note auto-retries on `online` (up to 3 automatic attempts) and finishes polishing.
7. Test a **3-note merge** from Notes → **Select** → select 3 notes → **Merge 3 notes**.

### iPhone (iOS Safari)
1. Open the deployed HTTPS URL in Safari on iPhone.
2. Confirm the **Install Kōrero Notes** card and **Settings → Install app** show **Share → Add to Home Screen** instructions.
3. Tap **Share → Add to Home Screen** and open Kōrero Notes from the home screen.
4. Verify safe-area bottom inset spacing, `44 px` minimum touch targets, microphone permission prompt on `/record`, and `audio/mp4` recording fallback.
5. Verify offline queueing in Airplane mode, reconnection recovery, and Markdown / ZIP export.

---

## 4. Known Limitations

- **No true home-screen widget:** Mobile OS home-screen widgets require native Android/iOS extensions. Kōrero Notes provides a standalone PWA icon and a home-screen long-press **New voice note** shortcut (`/record`) instead.
- **No cloud sync:** There are no user accounts or remote databases. Notes, categories, custom vocabulary, and audio drafts live only on the current device/browser. Clearing browser site data removes local notes unless exported first via **Settings → Export Markdown / Agent Pack**.
- **Automatic retry cap:** Queued offline drafts automatically retry up to **3 times** before pausing; manual **Retry** remains available indefinitely while the draft is saved.

---

## 5. Privacy Note

- **Notes are stored on the device:** All notes, edited Markdown, transcripts, settings, and retained audio recordings are stored locally in your browser's IndexedDB (`korero-notes`).
- **On-demand AI processing only:** Audio and text leave your device only when you capture/retry transcription (`/api/transcribe`), polish a note (`/api/polish`), or merge notes (`/api/merge`). Requests are sent over HTTPS to the app server (`store: false`), are never cached by the service worker, and are not persisted in a server database.
