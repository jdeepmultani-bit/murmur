<div align="center">

<img src="resources/icon.png" width="120" alt="Murmur logo" />

# Murmur

### The free, offline Wispr Flow alternative for Windows

**Voice typing and speech-to-text that runs on your own PC.** Hold a key, talk, release. Murmur types what you said into any app, with no cloud, no account and no subscription needed to use it. Free and open source.

[![Release](https://img.shields.io/github/v/release/jdeepmultani-bit/murmur?color=6c4cff&label=release)](https://github.com/jdeepmultani-bit/murmur/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-6c4cff)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-6c4cff)
![Works offline](https://img.shields.io/badge/works-offline-2ea44f)

[**Download for Windows**](https://github.com/jdeepmultani-bit/murmur/releases/latest) &nbsp;·&nbsp; [Why Murmur](#why-murmur-as-a-wispr-flow-alternative) &nbsp;·&nbsp; [FAQ](#faq) &nbsp;·&nbsp; [Features](#features) &nbsp;·&nbsp; [Before and after](#before-and-after) &nbsp;·&nbsp; [Build from source](#building-from-source)

<br />

<img src="docs/screenshots/home.png" alt="Murmur home screen" width="900" />

</div>

<br />

**Murmur is a free, open-source alternative to [Wispr Flow](https://wisprflow.ai)** for people who want AI voice dictation without sending their voice to someone else's server. It works in any app: email, chat, documents, your code editor, ChatGPT or Claude. Speech-to-text runs offline on your own graphics card or processor using OpenAI's Whisper models through [whisper.cpp](https://github.com/ggml-org/whisper.cpp), and filler words and false starts are cleaned up as you speak.

If you searched for a **free Wispr Flow alternative**, an **offline dictation app for Windows**, a **private voice-to-text tool**, or a **local Whisper dictation app**, that's what this is. It can also learn your vocabulary from an **Obsidian vault** or any folder of Markdown notes.

## Why Murmur as a Wispr Flow alternative

| | |
|---|---|
| **Free and open source** | MIT licensed. Download it, read the code, change it. No account or sign-up. |
| **Offline** | Dictation works with no internet once a speech model is installed. No audio leaves your PC in local mode. |
| **Connected to your second brain** | Point it at an Obsidian vault (or any folder of Markdown notes) and it learns the names, projects and jargon you actually write, so they're spelled right. Read-only and local. |
| **Pick your engine** | Graphics card (Vulkan), Processor (CPU), or the optional Groq cloud engine. Use Groq first with your PC as the backup, or the other way round. |
| **No accounts, no telemetry** | Nothing to sign up for. The app's own pages can't make network requests. An optional update check can be switched off. |
| **Safe engine switching** | A model is downloaded, checked against a SHA-256, and proven on a real spoken test phrase before it replaces your working engine. A failed switch leaves the old one running. |

## Before and after

What you say on the left. What Murmur types on the right. These are real outputs from Murmur's cleanup rules, not mock-ups.

<p align="center"><img src="docs/screenshots/before-after.png" alt="Before and after: what you say versus what Murmur types" width="900" /></p>

<p align="center"><img src="docs/screenshots/examples.png" alt="Three everyday examples: an email, a chat message and a formal note, with removed fillers and fixes highlighted" width="900" /></p>

| You say | Murmur types |
|---|---|
| *um you know i was thinking we could uh maybe start with the offline angle* | You know I was thinking we could maybe start with the offline angle |
| *i pushed it to git hub and added the notes to my obsidian vault* | I pushed it to GitHub and added the notes to my Obsidian vault |
| *send me the details at my calendar link* | Send me the details at https://cal.com/alex |
| *can you send the invoice by friday full stop and cc finance* | Can you send the invoice by friday. And cc finance |

Fillers vanish, the first word gets a capital, spoken punctuation becomes punctuation, your dictionary fixes names (`git hub` becomes `GitHub`), and a snippet trigger expands to the text you saved. The input here is deliberately bare words; Whisper normally adds its own punctuation and capitals first. Cleanup is plain rules that give the same result every time. An optional Groq pass can tidy longer, messier speech.

## Features

- **Push-to-talk and hands-free.** Hold `Ctrl+Alt` to talk, or tap `Ctrl+Win` to start and stop. Both are changeable, and there's a double-tap option too.
- **Cleans up as you speak.** Drops filler words, handles corrections, false starts, spoken punctuation, bullet lists and email greetings and sign-offs.
- **Style per app.** Formatting adapts to where you're typing (chat, email, documents). Add your own rules.
- **Dictionary and replacements.** Teach it names and spellings, or swap one phrase for another.
- **Snippets.** Say a trigger like "my calendar link" and it types the saved text. Snippets can live in a note in your vault too.
- **Obsidian vault sync.** Learns spellings from your notes. Turn terms off one by one.
- **Notetaker.** Takes notes on a call: transcript, summary, action items and decisions (`Ctrl+Alt+N`).
- **Insights.** Words dictated, speaking pace, time saved, where you dictate, streaks, and what Murmur fixed for you.
- **History.** The raw transcript next to the cleaned text, with what changed. Keep it as long as you like, or not at all.
- **A small on-screen bar** that shows recording state, docks to any screen edge, and follows your mouse between monitors.
- **One-click updates.** An Update button appears when a new version is out. Nothing installs until you click, and the check can be turned off.

## A look around

<table>
<tr>
<td width="50%"><b>Dictionary and your vault</b><br /><img src="docs/screenshots/dictionary.png" alt="Dictionary page" /></td>
<td width="50%"><b>Notetaker</b><br /><img src="docs/screenshots/notetaker.png" alt="Notetaker page" /></td>
</tr>
<tr>
<td width="50%"><b>Insights</b><br /><img src="docs/screenshots/insights.png" alt="Insights page" /></td>
<td width="50%"><b>History</b><br /><img src="docs/screenshots/history.png" alt="History page" /></td>
</tr>
<tr>
<td width="50%"><b>Snippets</b><br /><img src="docs/screenshots/snippets.png" alt="Snippets page" /></td>
<td width="50%"><b>Style</b><br /><img src="docs/screenshots/style.png" alt="Style page" /></td>
</tr>
</table>

<sub>Screenshots use invented demo data.</sub>

## The speech models

| Engine | Model | Runs on | Size |
|---|---|---|---|
| Graphics card | OpenAI Whisper large-v3-turbo (q5_0) through whisper.cpp with Vulkan | GPU with a Vulkan driver | 547 MB |
| Processor | OpenAI Whisper small.en (q5_1) through whisper.cpp | Any modern CPU, English only | 190 MB |
| Groq (optional) | `whisper-large-v3-turbo` on Groq's servers | The cloud | none |

**What Groq is for.** [Groq](https://groq.com) is an AI inference service with a free tier. In Murmur it does two optional jobs, both off until you add your own API key (setup explains how to get one):

1. **Cloud transcription**, in place of or alongside your local engine. This sends your audio to Groq.
2. **AI cleanup**, which tidies backtracking, lists and emails. This sends only text, using `qwen/qwen3.8-27b` with `openai/gpt-oss-20b` and `openai/gpt-oss-120b` as fallbacks. A safety check rejects any rewrite that adds words you didn't say.

Your key is encrypted with Windows DPAPI and never shown back in the interface.

## What works offline, and what needs internet

| Feature | Internet needed? |
|---|---|
| Dictation with the Graphics card or Processor engine | No, after the model is installed |
| Downloading a speech model | **Yes, once.** From Hugging Face, checked against a SHA-256 before use. |
| Groq transcription or AI cleanup (optional) | Yes |
| Update check (optional, on by default) | Yes. Asks GitHub for the latest release number. |
| Settings, history, dictionary, vault sync, meeting transcripts | No. Stored on your PC. |

## Your second brain

Murmur reads an Obsidian vault, or any folder of Markdown notes, to build its dictionary. In the Dictionary page, choose the folder and switch vault sync on. It reads files only, skips very large ones and the `node_modules`, `graphify-out` and `Meetings` folders, and never writes to your notes. Murmur doesn't talk to other tools directly, so if your notes live in Markdown somewhere else, point it there.

## Install

1. Download the latest `Murmur-Setup-x.y.z.exe` from [Releases](https://github.com/jdeepmultani-bit/murmur/releases).
2. Run it. Windows SmartScreen may warn because the installer isn't code-signed yet: choose **More info > Run anyway**.
3. Follow the setup wizard to pick an engine and download its model.

**Requirements:** Windows 10 or 11, 64-bit. The Graphics card engine needs a GPU with a current Vulkan driver. If setup fails on it, choose **Processor**, which runs on any modern CPU.

## Updating

Murmur checks GitHub for a newer release a few seconds after it starts, then once a day. When there is one, an **Update to x.y.z** button appears at the top right of the app. Click it and Murmur downloads the update from this repo's Releases, verifies it, installs it and restarts. Your settings, history and downloaded models are kept. Nothing downloads until you click.

This check is the only connection Murmur makes on its own, and it sends nothing but a request for the latest release information. Turn it off in Settings > Check for updates and Murmur makes no connection at all. One-click updates arrived in 1.5.0, so earlier versions need the 1.5.0 installer once, by hand.

## Privacy

Everything is stored in `%APPDATA%\Murmur`: settings, history, dictionary, meeting transcripts (text only, never audio) and downloaded models. A small `timing.log` there records the first 80 characters of each dictation to diagnose slowness. Delete it any time.

## Building from source

Needs Node.js 20+ and Windows.

```powershell
npm install
npm test          # unit tests (vitest)
npm run typecheck
npm run dev       # run in development
npm run dist      # build the Windows installer into dist/
```

The `vendor/` folder (git-ignored) holds the speech engine, which you supply:

- `vendor/whisper-vk/` needs a [whisper.cpp](https://github.com/ggml-org/whisper.cpp) Vulkan build: `whisper-server.exe`, `whisper.dll`, `ggml.dll`, `ggml-base.dll`, `ggml-cpu.dll`, `ggml-vulkan.dll`, plus the Microsoft VC++ runtime DLLs (`msvcp140.dll`, `vcruntime140.dll`, `vcruntime140_1.dll`) so it starts on PCs that lack the runtime.
- Models download automatically on first run in dev too. You can also drop `ggml-large-v3-turbo-q5_0.bin` or `ggml-small.en-q5_1.bin` into `vendor/models/`.

### Project layout

- `src/main`: Electron main process (engine, hotkeys, models, Groq client, storage, update check)
- `src/renderer`: React dashboard, setup wizard and the overlay bar
- `src/shared`: pure logic with tests (cleanup, hotkey state machine, placement, engine switching)

## Current limitations

- Windows only. macOS and Linux are not supported yet.
- English-focused. The Processor model is English-only.
- The Graphics card engine depends on Vulkan driver quality.
- The installer is unsigned, so SmartScreen warns.
- Some apps running as administrator can't receive typed text from a normal-privilege app.
- Full-screen exclusive games may hide the overlay bar.
- Offline cleanup is rule-based, so very rambling speech can come out imperfect.

## Contributing

Issues and pull requests are welcome. Good first areas: clearer error messages when the engine fails to start, more cleanup rules with tests, code signing, and macOS groundwork. Please run `npm test` and `npm run typecheck` before opening a PR, and keep changes focused.

## FAQ

**Is there a free alternative to Wispr Flow?**
Yes. Murmur is a free, open-source voice dictation app for Windows with no account needed. [Download it here](https://github.com/jdeepmultani-bit/murmur/releases/latest).

**Is there an offline alternative to Wispr Flow?**
Yes. With the Graphics card or Processor engine, Murmur transcribes entirely on your PC and works with the internet off. You need internet once, to download the speech model.

**How is Murmur different from Wispr Flow?**
Murmur does the speech recognition locally instead of in the cloud, needs no account, is open source, and can learn your spellings from an Obsidian vault. It is a smaller project: Windows only, and its offline cleanup is rule-based rather than a large language model. Murmur is not affiliated with Wispr Flow.

**Is my voice private?**
In local mode, audio never leaves your PC. Groq cloud transcription is optional, off by default, and uses your own key. See [Privacy](#privacy).

**Which speech-to-text model does it use?**
OpenAI Whisper large-v3-turbo on a Vulkan GPU, or Whisper small.en on any CPU, both through whisper.cpp. See [the speech models](#the-speech-models).

**Does it work in any app?**
Yes. It types into whatever window has focus: browsers, Word, Outlook, Slack, VS Code, Notion, ChatGPT, Claude and more.

**Does it work on Mac or Linux?**
Not yet. Windows 10 and 11 (64-bit) only.

**What hardware do I need?**
Any 64-bit Windows 10 or 11 PC. A GPU with a Vulkan driver makes it faster; otherwise choose the Processor engine.

## Credits

Built with Electron, React, [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and OpenAI's Whisper models (MIT licensed). Inspired by [Wispr Flow](https://wisprflow.ai). Not affiliated with it.

## License

[MIT](LICENSE)
