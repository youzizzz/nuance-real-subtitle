# nuance-real-subtitle

[中文](README.md) | **English**

**Live bilingual subtitles** for the AI English video tutor at [Nuance Labs](https://app.nuancelabs.ai/):
what the tutor says and what you say, shown as the English original plus a translation, right on the bottom of the speaker's video.
Works in desktop Chrome, iPhone Safari and iPhone Chrome.

![Demo (Japanese translation)](docs/demo-ja.png)

> Unofficial project, not affiliated with Nuance Labs.

## Try the simplest option first: Chrome's built-in Live Caption

If you use desktop Chrome and **only need the tutor's words**, you don't need to install anything:

1. Open `chrome://settings/accessibility`
2. Turn on **Live Caption**; for translation also turn on **Live Translate** and pick a language
3. Back in the Nuance call, a caption bubble appears while the tutor speaks

![Chrome Live Caption settings](docs/live-caption-en.png)

Limitations: it only hears audio played by the page, so **your own speech is not captioned**; captions are in Chrome's
separate bubble, not on the tutor's video; and Chrome on phones doesn't have it. If that's not enough, use this project.

## What this project adds

| | Chrome Live Caption | This project |
|---|---|---|
| Tutor's speech | ✅ | ✅ |
| Your speech | ❌ | ✅ |
| Translation | ✅ (with Live Translate) | ✅ |
| Where captions appear | Separate bubble | On the speaker's video |
| iPhone (Safari / Chrome) | ❌ | ✅ |
| Accuracy | Chrome's own speech recognition | The site's own transcript, identical to what the site has |

## How it works

```mermaid
flowchart LR
  A["Nuance server"] -- "transcript events<br/>(nuance_live)" --> B["WebRTC data channel<br/>in your browser"]
  B --> W["Site keeps<br/>working as usual"]
  B --> C["This script reads<br/>tutor / your text"]
  C --> D["Translate<br/>Chrome built-in / Google"]
  D --> E["Subtitle on the<br/>speaker's video"]
```

The site already streams both sides' speech as text to the browser (the `nuance_live` topic on the LiveKit data channel,
see the [official docs](https://docs.nuancelabs.ai/server-events)); the page just doesn't show it.
This project reads those events at the `RTCDataChannel` level and overlays subtitles. **No speech recognition, no audio upload**,
and the site's own features are untouched.

- Shown only during a conversation: appears when it starts, disappears when it ends; not on the home or replay pages
- Shows only the latest sentence: tutor's on the tutor video, yours on your video (on the tutor video if your camera is off)
- The subtitle doesn't block clicks

## Install

### Desktop Chrome (extension)

1. Download this repo (green Code button → Download ZIP) and unzip
2. Open `chrome://extensions` and turn on **Developer mode** (top right)
3. **Load unpacked** → pick the unzipped folder (the one containing `manifest.json`)
4. Reload the Nuance page; subtitles appear once the call starts

Translation uses Chrome's built-in offline translator when available (click the page once the first time to download the model), otherwise Google.

### iPhone Safari (recommended, loads automatically)

1. Install the free **Userscripts** app from the App Store (by Justin Wasack / quoid)
2. Settings → Apps → Safari → Extensions → Userscripts: turn on and allow it on app.nuancelabs.ai
3. Open [dist/nuance-subtitle.user.js](dist/nuance-subtitle.user.js) → Raw, select all and copy;
   in Safari tap the extensions icon left of the address bar → Userscripts → New JS, paste and save
4. Open Nuance and start a call; subtitles appear automatically

### iPhone Chrome / Safari (bookmarklet)

Chrome on iOS doesn't support extensions, so use a bookmark:

1. Open [dist/bookmarklet.txt](dist/bookmarklet.txt) → Raw, select all and copy
2. Bookmark any page, edit it: name it `subtitle`, replace the URL with what you copied
   (if desktop Chrome is signed in to the same account, a bookmark added there syncs to your phone)
3. Open Nuance and, **before starting the call**:
   - Chrome: type `subtitle` in the address bar and tap the bookmark in the suggestions
   - Safari: tap `subtitle` in your bookmarks
4. Wait for the "Subtitles x.x loaded" toast, then start the call. Tap it again after reloading the page.
   If it says an older version is running, reload the page and tap it again

## Choosing the translation language

By default subtitles are translated into **your browser / system language** (Japanese system → Japanese, and so on).
If your browser language is English, nothing is translated and only the original is shown.

To pick a language yourself, run this on the Nuance page and reload:

```js
localStorage.nuanceSubtitleLang = 'ja'
```

- **Desktop**: on the Nuance page press F12 → Console, paste and press Enter
- **Phone**: create a bookmark whose URL is `javascript:localStorage.nuanceSubtitleLang='ja';location.reload()`
  and tap it once on the Nuance page (bookmarklet users: tap the `subtitle` bookmark again after the reload)

Common codes: `zh` Simplified Chinese, `zh-TW` Traditional Chinese, `ja` Japanese, `ko` Korean, `es` Spanish, `fr` French, `de` German;
any code Google Translate supports works. Back to default: `localStorage.removeItem('nuanceSubtitleLang')`.

## Known limitations

- Chrome's built-in translator isn't available on phones, so phones use the Google Translate endpoint and need to reach Google
- Messages you type are not in the transcript events, so they get no subtitles
- May break if the site changes its event format or page structure

## Development

- `subtitle.js`: the core script, shared by all three install methods
- `manifest.json`: the desktop Chrome extension
- `build.js`: `node build.js` generates the two phone versions under `dist/` (rerun after editing subtitle.js)

## Final note

Nuance Labs is still in **Preview**, and the team may well add subtitles and translation themselves later.
This project is just a stopgap until then; once an official feature ships, you won't need it.

## License

MIT
