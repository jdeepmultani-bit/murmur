<div align="center">

<img src="resources/icon.png" width="112" alt="Murmur logo" />

# Murmur

### Offline voice dictation and meeting notes for Windows

**Hold a key, talk, let go. Murmur types what you said into any app.** Speech recognition runs on your own PC, so it works without internet, an account or a subscription. Free and open source.

[![Release](https://img.shields.io/github/v/release/jdeepmultani-bit/murmur?color=265947&label=release)](https://github.com/jdeepmultani-bit/murmur/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-265947)](LICENSE)
![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-265947)
![Works offline](https://img.shields.io/badge/works-offline-2ea44f)

[**Download for Windows**](https://github.com/jdeepmultani-bit/murmur/releases/latest) &nbsp;·&nbsp; [Features](#features) &nbsp;·&nbsp; [Offline and Groq](#what-works-offline-and-what-needs-groq) &nbsp;·&nbsp; [Install](#install) &nbsp;·&nbsp; [FAQ](#faq) &nbsp;·&nbsp; [Build from source](#building-from-source)

<br />

<img src="docs/screenshots/home.jpg" alt="Murmur home screen in the Calm look, light theme" width="900" />

</div>

<br />

Murmur is a free, open-source dictation app for Windows, in the same space as [Wispr Flow](https://wisprflow.ai). It works in any app: email, chat, documents, your code editor, ChatGPT or Claude. Speech-to-text runs on your graphics card or processor with OpenAI's Whisper models through [whisper.cpp](https://github.com/ggml-org/whisper.cpp), and filler words, false starts and spoken corrections are tidied by rules that run on your PC. An optional Groq key adds AI cleanup and AI meeting notes.

**New in 2.0:** a new design with two looks, a rebuilt Notetaker, email layout with spoken subject lines, a warm mic so first words are not lost, silent updates, and much lower memory use in the tray. See the [2.0.0 release notes](docs/RELEASE-2.0.0.md).

## Screenshots

<table>
<tr>
<td width="50%"><b>Notetaker</b><br /><img src="docs/screenshots/notetaker.jpg" alt="Notetaker showing a meeting summary and topics with time ranges" /></td>
<td width="50%"><b>Insights</b><br /><img src="docs/screenshots/insights.jpg" alt="Insights page with speaking pace, fixes made and time saved" /></td>
</tr>
<tr>
<td width="50%"><b>Style</b><br /><img src="docs/screenshots/style.jpg" alt="Style page with a live preview and a tone per app" /></td>
<td width="50%"><b>Settings</b><br /><img src="docs/screenshots/settings.jpg" alt="Settings page with shortcuts, microphone and speech engine" /></td>
</tr>
<tr>
<td width="50%"><b>Calm, dark</b><br /><img src="docs/screenshots/notetaker-dark.jpg" alt="Notetaker in the Calm look, dark theme" /></td>
<td width="50%"><b>Fresh, light</b><br /><img src="docs/screenshots/home-fresh.jpg" alt="Home screen in the Fresh look, light theme" /></td>
</tr>
</table>

<p align="center"><img src="docs/screenshots/pill-v2.jpg" alt="The on-screen pill: idle, hover, listening, processing and done" width="820" /></p>

<p align="center"><img src="docs/screenshots/home-dark.jpg" alt="Home in dark mode" width="760" /></p>

<p align="center"><sub>Screenshots use demo data.</sub></p>

## Before and after

What you say on the left, what Murmur types on the right. These are real outputs of Murmur's offline cleanup rules in 2.0, with no AI involved.

<p align="center"><img src="docs/screenshots/before-after-v3.jpg" alt="Before and after: what you say and what Murmur types" width="820" /></p>

<details><summary>Same examples as text</summary>

| You say | Murmur types |
|---|---|
| *um you know i was thinking we could uh maybe start with the offline angle* | You know I was thinking we could maybe start with the offline angle |
| *Let's meet at 9, actually make that 9:30.* | Let's meet at 9:30. |
| *let's meet on tuesday no wait wednesday* | Let's meet on Wednesday |
| *I need to get milk, eggs, bread and coffee.* | I need to get:<br>- Milk<br>- Eggs<br>- Bread<br>- Coffee |
| *I pushed the fix to git hub and updated the java script and the type script config.* | I pushed the fix to GitHub and updated the JavaScript and the TypeScript config. |
| *go to murmur dot app slash help* | Go to murmur.app/help |
| *email me at alex.rivera at gmail dot com* | Email me at alex.rivera@gmail.com |
| *send me the details at my calendar link* | Send me the details at https://cal.com/alex (a snippet you saved) |

In an email app, a spoken greeting and sign-off get their own lines:

```
You say:       Hi Sam, um, thanks for sending the draft over. I had a look and the numbers
               work for me. Can we go through the timeline on Friday? Thanks, Alex.

Murmur types:  Hi Sam,

               Thanks for sending the draft over. I had a look and the numbers work for me.
               Can we go through the timeline on Friday?

               Thanks,
               Alex
```

</details>

Cleanup is plain rules, so the same words give the same result every time. Very rambling speech can still come out imperfect; the optional Groq pass is there for that.

## Features

### Dictation

- **Works in any app.** Hold `Ctrl+Alt` to talk, or press `Ctrl+Win` once to start and again to stop. A double-tap key (Caps Lock by default) also works. All shortcuts can be changed.
- **Fully offline.** With the Graphics card or Processor engine and AI cleanup off, no audio or text leaves your PC (apart from the update check).
- **Cleans up as you speak.** Removes fillers and false starts, turns spoken punctuation into punctuation, capitalises weekdays and months, and turns spoken lists into bullets.
- **Spoken self-corrections.** "No wait", "actually make that", "sorry I meant", "scratch that" and similar keep only the corrected version. Phrases like "scratch that itch" are left alone.
- **Tech words and addresses.** GitHub, JavaScript, TypeScript and similar are spelled right, and a misheard "nmp install" becomes `npm install`. Spoken web addresses ("murmur dot app slash help") and email addresses ("alex.rivera at gmail dot com") are joined up.
- **Your words.** A dictionary for names and jargon, replacements, snippets you trigger by voice, and near-miss fixes (if Whisper hears a word that sounds like a dictionary term of five letters or more, it is corrected). It can learn terms from an Obsidian vault or any folder of Markdown notes, read-only.
- **First words kept.** The mic opens on the first tap and holds about 320 ms of audio, so a quick "yes please" does not lose its first word. Whispered speech and very short phrases are handled too.
- **Mic-too-loud warning.** If your mic is clipping, Murmur tells you once a day to lower its level, because distorted audio garbles recognition.
- **Better accuracy on strong GPUs.** On a strong graphics card, the local engine uses beam search (width 5). On a small synthetic set of fast, mumbled and noisy clips this cut the word error rate from 7.0% to 5.6%, for about 100 ms more per 5 seconds of audio. Other PCs use the faster greedy search.
- **Style per app.** A tone for chat, work chat, email and other apps, with a live preview, plus your own find-and-replace rules.

### Email

- **Email layout.** In email apps (Outlook, Gmail, Thunderbird and more, including web mail), the greeting, paragraphs and sign-off each get their own line. Murmur never invents a greeting or sign-off. Off, email apps only (default) or any app.
- **Spoken subject.** Say "subject: invoice for March", then the message. In a new Gmail or Outlook compose window, the subject goes in the subject box and the message in the body. Elsewhere the first line is `Subject: ...`.
- **Automatic subject.** If you did not say one and the subject box is empty, Murmur fills it after the message is typed: from Groq if AI cleanup is on, otherwise from the first words of the message.

### Notetaker

Start notes with `Ctrl+Alt+N`, the Start notes button, or the "Meeting detected" notification for Zoom, Teams, Google Meet, Slack huddles, Discord and Webex. Nothing is recorded until you start notes yourself.

- **Me and Them.** Your microphone is labelled Me and the call audio is labelled Them. When the AI can tell who spoke, names appear as participants.
- **Quick notes, offline.** When a meeting ends, Murmur picks a summary, decisions, open questions and action items from the transcript with plain rules, no internet needed.
- **AI notes (Groq key).** With a Groq key and AI cleanup on: a title, a short summary, topics with time ranges, decisions, open questions and action items with owners. If Groq fails, the quick notes stay. **Create AI notes** does the same for meetings recorded earlier.
- **Action items.** Each has an owner and a tick box.
- **Transcript.** Searchable, with a search across all meetings. Copy as Markdown or save to your vault.
- **Ask AI (Groq key).** Ask a question about one meeting. If the answer is not in the notes, it says so.
- **Audio, if you want it.** Keep audio is a switch in the Notetaker. Play it back, click a line to jump there, and delete the audio without deleting the notes.
- **Stops by itself.** When the call window has been gone for a minute and nobody has spoken for that minute, after 10 minutes of silence, or after 4 hours.

### Looks and the pill

- **Two looks, light and dark.** Calm (default, quiet green) and Fresh (bright blue with soft tints), plus a System theme that follows Windows.
- **A small on-screen pill.** It shows the mic state and nothing else. While you speak, the tick inserts the text and the X cancels. Dock it to any screen edge; while idle it follows your mouse to other monitors.

### Insights and history

- Words dictated, speaking pace, time saved, streaks, where you dictate and what Murmur fixed. An optional speed test compares your typing speed with your speaking speed, so "time saved" uses your own typing speed instead of an average.
- History keeps the raw transcript next to the cleaned text for as long as you choose, or not at all.

### Light on your PC

- **About 45 MB of memory in the tray**, down from about 300 MB in 1.6.2. Measured in the Task Manager Memory column on our test PC (Radeon RX 7800 XT). Closing the dashboard frees its memory; the meeting engine runs only during a meeting. After 10 idle minutes the speech model is unloaded too (change it under Settings, "Free memory when idle"); it reloads in about a second when you press your shortcut.
- **Silent updates.** Murmur downloads updates in the background and installs them when you are not dictating, not in a meeting and not using its window. You can turn this off.

## What works offline, and what needs Groq

[Groq](https://groq.com) is an AI inference service with a free tier. In Murmur it is optional and off until you add your own API key. The AI features need the key and the **AI cleanup with Groq** switch.

| Feature | Needs internet? | Needs a Groq key? |
|---|---|---|
| Dictation with the Graphics card or Processor engine | No, once the model is installed | No |
| Cleanup rules, self-corrections, dictionary, snippets, email layout, spoken subject | No | No |
| Notetaker: transcript, Me/Them labels, search, quick notes, saved audio | No | No |
| Downloading a speech model | **Yes, once.** From Hugging Face, checked against a SHA-256 | No |
| Groq transcription (an engine choice) | Yes | Yes |
| AI cleanup, AI subject, AI meeting notes, Create AI notes, Ask AI | Yes | Yes, plus the AI cleanup switch |
| Update check (on by default, can be turned off) | Yes. Asks GitHub for the latest release | No |

**If Groq is busy.** When Groq returns a rate-limit error, new audio goes to the local engine for 60 seconds and AI cleanup pauses for the same time, so dictation keeps working. In Groq-only mode with no local engine ready, Murmur waits briefly and tries once more.

### What is sent to Groq, and when

| What | When | What is sent |
|---|---|---|
| **Your voice** | Engine mode is Groq, or Groq first with this PC as backup. In "this PC first" mode, only when this PC's engine fails | The recording as a WAV file |
| Dictation text | AI cleanup is on, for dictations of six words or more | The transcript text, your style, the app type and your name (for a sign-off). No audio |
| Email subject | AI cleanup is on, new Gmail or Outlook compose window, no spoken subject | The first 2,000 characters of the message |
| Meeting notes | AI cleanup is on, after a meeting of at least 40 words, or when you press Create AI notes | The transcript text with speaker labels and time stamps. No audio |
| Ask AI | You press Ask | Your question, the note's summary and the 12 best-matching transcript lines. No audio |

AI cleanup output is only used if it adds no word you did not say; otherwise Murmur's own rules are used. Text models: `qwen/qwen3.8-27b`, with `openai/gpt-oss-20b` and `openai/gpt-oss-120b` as fallbacks. Audio: `whisper-large-v3-turbo`. Your key is encrypted with Windows DPAPI and never shown back.

## Privacy

- Everything is stored on your PC in `%APPDATA%\Murmur`: settings, history, dictionary, meeting notes and models. No account, no telemetry.
- Dictation audio is held in memory so a failed dictation can be retried, and is not written to disk. Meeting audio is saved only if you turn on Keep audio.
- The app's own pages cannot make network requests. Without Groq, the only connection Murmur makes on its own is the update check, and you can switch it off.
- A small `timing.log` records the first 80 characters of each dictation to help diagnose slowness. Delete it any time.

## Engines

| Engine | Model | Runs on | Download |
|---|---|---|---|
| Graphics card | Whisper large-v3-turbo (q5_0), whisper.cpp with Vulkan | GPU with a current Vulkan driver | 547 MB |
| Processor | Whisper small.en (q5_1), whisper.cpp | Any 64-bit CPU, English only | 190 MB |
| Groq (optional) | `whisper-large-v3-turbo` on Groq's servers | The cloud | none |

Pick **Graphics card** if you have a recent GPU; setup tells you which one it found. Pick **Processor** if you have no suitable GPU. A new model is downloaded, checked against its SHA-256 and tested on a spoken phrase before it replaces your working engine, so a failed switch leaves the old one running. You can also run Groq first with your PC as backup, or the other way round.

## Install

1. Download `Murmur-Setup-2.0.0.exe` from [Releases](https://github.com/jdeepmultani-bit/murmur/releases/latest).
2. Run it. The installer is not code-signed yet, so Windows SmartScreen may warn: choose **More info > Run anyway**.
3. The setup wizard asks your name (for email sign-offs), picks an engine and downloads its model, checks your shortcuts and mic, and offers the optional speed test.
4. Click into any text box, hold `Ctrl+Alt`, speak, and let go.

Murmur starts with Windows in the system tray. You can turn that off in Settings.

### System requirements

- Windows 10 or 11, 64-bit.
- Graphics card engine: a GPU with a current Vulkan driver (NVIDIA, AMD or Intel). Otherwise use the Processor engine, which runs on any modern CPU.
- About 600 MB of disk for the Graphics card model, or 200 MB for the Processor model.
- A microphone. For meeting notes, Windows must share the call audio; if it does not, only your mic is recorded.

## FAQ

**Is Murmur free?**
Yes. MIT licensed, no account, no subscription. Groq has its own free tier if you want the optional AI features.

**Does it work without internet?**
Yes. With the Graphics card or Processor engine, dictation, cleanup and quick meeting notes all work offline. You need internet once, to download the speech model.

**How is it different from Wispr Flow?**
Murmur does speech recognition on your PC instead of in the cloud, needs no account and is open source. It is a smaller project: Windows only, English-focused, and its offline cleanup is rule-based rather than a large language model. Murmur is not affiliated with Wispr Flow.

**Is my voice private?**
In local mode, audio never leaves your PC. Groq transcription is optional, off by default and uses your own key. See [What is sent to Groq](#what-is-sent-to-groq-and-when).

**Does the Notetaker need a Groq key?**
No. It records, transcribes and writes quick notes on your PC. The AI title, topics, owners, Create AI notes and Ask AI need a key.

**Does it work on Mac or Linux?**
Not yet.

**Why does SmartScreen warn?**
The installer is not code-signed yet. The source is here if you would rather build it yourself.

## Current limitations

- Windows only, English-focused. The Processor model is English only.
- The Graphics card engine depends on Vulkan driver quality.
- Apps running as administrator cannot receive text typed by a normal app.
- Full-screen exclusive games may hide the pill.
- The subject box is filled only in new Gmail and Outlook compose windows.
- Calls are detected for Zoom, Teams, Google Meet, Slack huddles, Discord and Webex. Other calls can still be recorded by starting notes yourself.

## Building from source

Needs Node.js 20+ and Windows.

```powershell
npm install
npm test          # 378 unit tests (vitest)
npm run typecheck
npm run dev       # run in development
npm run dist      # build the Windows installer into dist/
```

The `vendor/` folder (git-ignored) holds the speech engine, which you supply:

- `vendor/whisper-vk/` needs a [whisper.cpp](https://github.com/ggml-org/whisper.cpp) Vulkan build: `whisper-server.exe`, `whisper.dll`, `ggml.dll`, `ggml-base.dll`, `ggml-cpu.dll`, `ggml-vulkan.dll`, plus the Microsoft VC++ runtime DLLs (`msvcp140.dll`, `vcruntime140.dll`, `vcruntime140_1.dll`).
- Models download on first run in dev too. You can also put `ggml-large-v3-turbo-q5_0.bin` or `ggml-small.en-q5_1.bin` in `vendor/models/`.

Project layout:

- `src/main`: Electron main process (engine, hotkeys, models, Groq client, storage, meetings, updates, windows)
- `src/renderer`: React dashboard, setup wizard and the pill
- `src/shared`: pure logic with tests (cleanup, layout, notes, hotkey state machine, placement, engine switching, update policy)

## Contributing

Issues and pull requests are welcome. Good areas to start: clearer engine error messages, more cleanup rules with tests, code signing, and macOS groundwork. Please run `npm test` and `npm run typecheck` before opening a PR.

## Credits

Built with Electron, React, [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and OpenAI's Whisper models (MIT licensed).

## License

[MIT](LICENSE)
