# Murmur

Hold a key, talk, release. Murmur types what you said into whatever app you're using. Speech recognition runs on your own PC with [whisper.cpp](https://github.com/ggml-org/whisper.cpp), so dictation works with no internet connection once a speech model is installed.

> Status: first public release (v1.3.1). Windows only for now.

## Features

- **Push-to-talk and hands-free.** Hold `Ctrl+Alt` to talk, or tap `Ctrl+Win` to start and stop. Both are changeable.
- **Local speech engine.** GPU (Vulkan) or CPU, chosen in setup. No audio leaves your PC in local mode.
- **Cleanup as you speak.** Removes filler words, handles corrections ("no, actually, it was X"), spoken punctuation, bullet lists and email sign-offs.
- **Personal dictionary and snippets.** Optionally learns spellings from an Obsidian vault (read-only, local).
- **Meeting notes.** Offers to transcribe a call and produce notes (`Ctrl+Alt+N`).
- **A small on-screen bar** that shows recording state and follows your mouse between monitors.

## What works offline, and what needs internet

| Feature | Internet needed? |
|---|---|
| Dictation with the Graphics card or Processor engine | No, after the model is installed |
| Downloading a speech model (first run) | **Yes, once.** About 547 MB (Graphics card) or 190 MB (Processor), from Hugging Face. Checked against a SHA-256 before use. |
| Groq cloud engine (optional) | Yes. Your audio is sent to Groq to be transcribed. |
| Groq AI cleanup (optional, off by default) | Yes. Only text is sent. Output that adds words you didn't say is rejected. |
| Settings, history, dictionary, vault sync, meeting transcripts | No. Stored on your PC. |

Murmur has no accounts, no telemetry and no analytics. The app's own pages are locked to bundled files, so the interface itself makes no network requests. The only outbound connections are the model download and, if you turn them on, Groq.

If you use Groq, paste your own API key in setup. It is encrypted with Windows DPAPI and never shown back in the interface.

## Install

1. Download the latest `Murmur-Setup-x.y.z.exe` from the Releases page.
2. Run it. Windows SmartScreen may warn because the installer isn't code-signed yet: choose **More info > Run anyway**.
3. Follow the setup wizard to pick an engine and download its model.

**Requirements:** Windows 10 or 11, 64-bit. The Graphics card engine needs a GPU with a current Vulkan driver; if setup fails on it, choose **Processor**, which runs on any modern CPU.

## Updating

There is no automatic updater. To update, download the newer installer and run it over the existing install. Your settings and models are kept.

## Privacy

Everything is stored in `%APPDATA%\Murmur`: settings, history, dictionary, meeting transcripts (text only, never audio) and downloaded models. A small `timing.log` there records the first 80 characters of each dictation to diagnose slowness; delete it any time. Set history retention in Settings.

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

- `src/main`: Electron main process (engine, hotkeys, models, Groq client, storage)
- `src/renderer`: React dashboard, setup wizard and the overlay bar
- `src/shared`: pure logic with tests (cleanup, hotkey state machine, placement, engine switching)

## Current limitations

- Windows only. macOS and Linux are not supported yet.
- English-focused. The CPU model is English-only.
- The Graphics card engine depends on Vulkan driver quality.
- The installer is unsigned, so SmartScreen warns.
- Some apps running as administrator can't receive typed text from a normal-privilege app.
- Full-screen exclusive games may hide the overlay bar.

## Contributing

Issues and pull requests are welcome. Good first areas: clearer error messages when the engine fails to start, more cleanup rules with tests, and macOS groundwork. Please run `npm test` and `npm run typecheck` before opening a PR, and keep changes focused.

## Credits

Built with Electron, React, [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and OpenAI's Whisper models (MIT licensed).

## License

Not yet chosen. Add a `LICENSE` file before accepting contributions.
