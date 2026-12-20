<div align="center">

<img src="resources/icon.png" width="112" alt="Murmur logo" />

# Murmur

### Offline voice dictation and meeting notes for Windows

**Hold a key, talk, let go. Murmur types what you said into any app.** Speech recognition runs on your own PC: no internet, no account, no subscription. Free and open source.

[![Release](https://img.shields.io/github/v/release/jdeepmultani-bit/murmur?color=265947&label=release)](https://github.com/jdeepmultani-bit/murmur/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-265947)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-265947)
![Works offline](https://img.shields.io/badge/works-offline-2ea44f)

[**Download for Windows**](https://github.com/jdeepmultani-bit/murmur/releases/latest) &nbsp;·&nbsp; [Dictation](#dictation) &nbsp;·&nbsp; [Notetaker](#notetaker) &nbsp;·&nbsp; [Privacy and Groq](#privacy-and-groq) &nbsp;·&nbsp; [Install](#install) &nbsp;·&nbsp; [FAQ](#faq)

<br />

<img src="docs/screenshots/home.jpg" alt="Murmur home screen in the Calm look, light theme" width="900" />

<sub>Screenshots use demo data.</sub>

</div>

<br />

Murmur is a free dictation app for Windows, in the same space as [Wispr Flow](https://wisprflow.ai). It works in email, chat, documents, your code editor, ChatGPT or Claude. Speech-to-text runs on your graphics card or processor with OpenAI's Whisper models through [whisper.cpp](https://github.com/ggml-org/whisper.cpp). Filler words, false starts and spoken corrections are tidied by rules on your PC. An optional Groq key adds AI cleanup and AI meeting notes.

**New in 2.0:** a new design with two looks, a rebuilt Notetaker, email layout with spoken subjects, a warm mic so first words are not lost, silent updates and far lower memory use. [Release notes](docs/RELEASE-2.0.0.md).

## Dictation

Hold `Ctrl+Alt` to talk, or press `Ctrl+Win` once to start and again to stop. A double-tap key (Caps Lock by default) works too. All shortcuts can be changed.

<p align="center"><img src="docs/screenshots/before-after-v3.jpg" alt="Before and after: what you say and what Murmur types" width="820" /></p>

These are real outputs of the offline rules, no AI involved.

- **Cleans up as you speak.** Removes fillers and false starts, adds punctuation, and turns spoken lists into bullets.
- **Self-corrections.** "No wait", "actually make that" and "scratch that" keep only the corrected version.
- **Tech words and addresses.** GitHub, JavaScript and `npm install` come out right; "murmur dot app slash help" becomes `murmur.app/help`.
- **Your words.** A dictionary, replacements and voice snippets. It can learn names from an Obsidian vault or any Markdown folder, read-only.
- **First words kept.** The mic opens on the first tap, so a quick "yes please" keeps its first word.

<details><summary>More examples as text</summary>

| You say | Murmur types |
|---|---|
| *um you know i was thinking we could uh maybe start with the offline angle* | You know I was thinking we could maybe start with the offline angle |
| *let's meet on tuesday no wait wednesday* | Let's meet on Wednesday |
| *I pushed the fix to git hub and updated the java script config.* | I pushed the fix to GitHub and updated the JavaScript config. |
| *email me at alex.rivera at gmail dot com* | Email me at alex.rivera@gmail.com |
| *send me the details at my calendar link* | Send me the details at https://cal.com/alex (a saved snippet) |

</details>

### Email

In email apps (Outlook, Gmail, Thunderbird and web mail), the greeting, paragraphs and sign-off each get their own line. Murmur never invents a greeting. Say "subject: invoice for March" first and it goes into the subject box of a new Gmail or Outlook message; if you don't, Murmur fills the subject for you.

### Style per app

<p align="center"><img src="docs/screenshots/style.jpg" alt="Style page with a live preview and a tone per app" width="760" /></p>

A tone for chat, work chat, email and other apps, with a live preview and your own find-and-replace rules.

## The pill

<p align="center"><img src="docs/screenshots/pill-v2.jpg" alt="The on-screen pill: idle, hover, listening, processing and done" width="820" /></p>

A small pill at the edge of your screen shows the mic state and nothing else. While you speak, the tick types the text and the X cancels. Dock it to any edge; it follows your mouse across monitors.

## Notetaker

<p align="center"><img src="docs/screenshots/notetaker.jpg" alt="Notetaker showing a meeting summary and topics with time ranges" width="900" /></p>

Start notes with `Ctrl+Alt+N`, the Start notes button, or the "Meeting detected" prompt for Zoom, Teams, Google Meet, Slack huddles, Discord and Webex. Nothing is recorded until you start it.

- **Me and Them.** Your mic and the call audio are labelled separately.
- **Quick notes, offline.** Summary, decisions, open questions and action items, with no internet.
- **AI notes (Groq key).** Title, topics with time ranges and action items with owners. **Ask AI** answers questions about a meeting, and says so when the answer isn't there.
- **Searchable transcript.** Copy as Markdown or save to your vault. Keeping audio is optional.
- **Stops by itself** when the call ends, after 10 minutes of silence, or after 4 hours.

## Looks

<table>
<tr>
<td width="50%"><b>Calm, dark</b><br /><img src="docs/screenshots/notetaker-dark.jpg" alt="Notetaker in the Calm look, dark theme" /></td>
<td width="50%"><b>Fresh, light</b><br /><img src="docs/screenshots/home-fresh.jpg" alt="Home screen in the Fresh look, light theme" /></td>
</tr>
</table>

Two looks, Calm (default) and Fresh, each in light and dark, or following Windows.

## Insights

<p align="center"><img src="docs/screenshots/insights.jpg" alt="Insights page with speaking pace, fixes made and time saved" width="760" /></p>

Words dictated, speaking pace, time saved and what Murmur fixed. An optional speed test measures your typing so "time saved" uses your own speed. History keeps raw and cleaned text for as long as you choose, or not at all.

## Settings and engines

<p align="center"><img src="docs/screenshots/settings.jpg" alt="Settings page with shortcuts, microphone and speech engine" width="760" /></p>

| Engine | Model | Runs on | Download |
|---|---|---|---|
| Graphics card | Whisper large-v3-turbo (q5_0), Vulkan | A GPU with a current Vulkan driver | 547 MB |
| Processor | Whisper small.en (q5_1) | Any 64-bit CPU, English only | 190 MB |
| Groq (optional) | `whisper-large-v3-turbo` | The cloud | none |

Setup picks the right engine for your PC. A new model is checked (SHA-256) and tested before it replaces your working one.

- **Light on your PC.** About 45 MB in the tray, down from about 300 MB in 1.6.2. After 10 idle minutes the speech model unloads and reloads in about a second on your shortcut.
- **Silent updates.** Installed in the background when you are not dictating or in a meeting. Can be turned off.

## Privacy and Groq

Everything stays in `%APPDATA%\Murmur` on your PC: no account, no telemetry. Dictation audio is never written to disk; meeting audio only if you turn on Keep audio. Without Groq, the only connection Murmur makes is the update check, which you can switch off.

[Groq](https://groq.com) is optional, off until you add your own key, and has a free tier.

| Sent to Groq | When |
|---|---|
| Your voice (WAV) | Only if Groq is your engine, or your PC's engine fails in "this PC first" mode |
| Dictation text, no audio | AI cleanup on, six words or more |
| Meeting transcript, no audio | AI cleanup on, after a meeting or on Create AI notes |
| Your question and matching lines | When you press Ask AI |

AI output is used only if it adds no word you did not say. If Groq is rate-limited, dictation switches to your PC for 60 seconds. Your key is encrypted with Windows DPAPI.

## Install

1. Download the latest `Murmur-Setup-<version>.exe` from [Releases](https://github.com/jdeepmultani-bit/murmur/releases/latest).
2. Run it. The installer is not code-signed yet, so SmartScreen may warn: **More info > Run anyway**.
3. Setup picks an engine, downloads its model and checks your mic.
4. Click into any text box, hold `Ctrl+Alt`, speak, let go.

Needs Windows 10 or 11 (64-bit), a microphone, and 200–600 MB of disk for the model.

## FAQ

**Is it free?** Yes. MIT licensed, no account.

**Does it work offline?** Yes. Dictation, cleanup and quick meeting notes all work offline once the model is downloaded.

**How is it different from Wispr Flow?** Recognition runs on your PC, there is no account, and it is open source. It is smaller: Windows only, English-focused, with rule-based offline cleanup. Not affiliated with Wispr Flow.

**Does the Notetaker need Groq?** No. AI titles, topics, owners and Ask AI do.

**Mac or Linux?** Not yet.

**Limitations.** Apps running as administrator can't receive typed text. Full-screen games may hide the pill. The subject box is filled only in new Gmail and Outlook messages.

## Building from source

Needs Node.js 20+ and Windows.

```powershell
npm install
npm test          # unit tests (vitest)
npm run typecheck
npm run dev       # run in development
npm run dist      # build the installer into dist/
```

`vendor/whisper-vk/` (git-ignored) needs a [whisper.cpp](https://github.com/ggml-org/whisper.cpp) Vulkan build (`whisper-server.exe`, `whisper.dll`, the `ggml*.dll` files and the VC++ runtime DLLs). Models download on first run.

Layout: `src/main` (Electron main process), `src/renderer` (React dashboard, setup and pill), `src/shared` (pure logic with tests).

Issues and pull requests welcome. Run `npm test` and `npm run typecheck` first.

## License

[MIT](LICENSE). Built with Electron, React, [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and OpenAI's Whisper models.
