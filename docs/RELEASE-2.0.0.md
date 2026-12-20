# Murmur 2.0.0

Murmur 2.0 has a new design with two looks, a rebuilt Notetaker, better offline dictation and much lower memory use in the tray.
Everything you need for dictation still works fully offline. Groq stays optional.

## New

- **New design.** Two looks, **Calm** (the default, quiet green) and **Fresh** (bright blue with soft tints), each in light and dark, plus a System theme. New wave logo. Every page is rebuilt. Change it in Settings > Appearance.
- **Rebuilt Notetaker.**
  - Me and Them: your mic and the call audio are tracked separately. Participants are named when the AI can tell who spoke.
  - **Quick notes (offline)** are written when a meeting ends: summary, decisions, open questions and action items, picked from the transcript without AI.
  - **AI notes** with a Groq key and AI cleanup on: title, summary, topics with time ranges, decisions, open questions, and action items with owners. If Groq fails, the quick notes stay.
  - **Create AI notes** for meetings recorded earlier.
  - Tick off action items. Search a transcript or all meetings. Copy as Markdown or save to your vault.
  - **Ask AI** about a meeting (Groq key needed).
  - **Keep audio** (off by default): play back, jump to a line, delete the audio without deleting the notes.
  - Stops by itself when the call window is gone and it has been quiet for a minute, after 10 minutes of silence, or after 4 hours.
- **Email layout and subject lines.** Greeting, paragraphs and sign-off each get their own line. Say "subject: ..." first and, in a new Gmail or Outlook compose window, the subject goes in the subject box. If you did not say one and the box is empty, Murmur fills it after typing the message.
- **First words kept.** The mic opens on the first tap and holds about 320 ms of audio, so a quick "yes please" keeps its first word.
- **Beam search on strong GPUs.** On a small synthetic set of fast, mumbled and noisy clips, word error rate went from 7.0% to 5.6% for about 100 ms more per 5 seconds of audio. Other PCs keep the faster greedy search.
- **Mic-too-loud warning.** If your mic clips, Murmur tells you (once a day) to lower its level.
- **Typing vs speaking speed test.** Optional, in the setup wizard and in Settings. "Time saved" then uses your own typing speed.
- **Silent automatic updates.** Updates download in the background and install when you are not dictating, not in a meeting and not using the Murmur window. **Check now** is in Settings > Updates.
- **A smaller pill.** Dark slate with copper level bars. Dock it to any screen edge; while idle it follows your mouse to other monitors.

## Better

- **Memory.** About 45 MB in the tray, down from about 300 MB in 1.6.2 (Task Manager, Memory column, on our test PC with a Radeon RX 7800 XT). Closing the dashboard frees its memory, and the meeting engine runs only during a meeting. After 10 idle minutes the speech model is unloaded too (change it under Settings, "Free memory when idle"); it reloads in about a second when you press your shortcut.
- **Offline cleanup.** More self-corrections ("actually make that 9:30", "I mean" after a comma or full stop, a lone day, name or number swapped), tech words, spoken web and email addresses, weekday and month capitals, and near-miss fixes for dictionary terms. Phrases like "scratch that itch" are left alone.
- **Quiet and short speech.** Whispered speech is lifted to a level Whisper can read, and very short phrases are padded so the local engine returns text.
- **Groq rate limits.** If Groq returns a rate-limit error, new audio goes to the local engine for 60 seconds and AI cleanup pauses for the same time, so dictation keeps working.
- **Fewer Groq tokens.** AI cleanup is skipped for dictations under six words. Ask AI sends only the 12 best-matching transcript lines.
- **Tests.** 378 automated tests.

## Fixed

- Auto-update restart loop, retry gaps, and switching updates off.
- Retrying a failed dictation keeps the text of the earlier parts of the recording.
- The graphics card cache could be saved empty; it is now checked at each start.
- A pill crash during a meeting ends the note and keeps what was recorded.
- The microphone test could hang without a result.
- A short, real "Thanks" is kept instead of being dropped as invented.
- The pill's hover and drag could get stuck after a resize.

## Updating from 1.6

- **Your data is kept:** dictionary, snippets, replacements, history, meeting notes, shortcuts, engine, Groq key and models. Notes saved by 1.6 still open.
- **Look.** Copper Ink becomes Calm and Field Notes becomes Fresh. Your Theme setting (System, Light or Dark) is kept.
- **CPU threads.** The default now follows your processor (half the logical cores, 2 to 8). If your saved value was 8, the old default, it is replaced by the new default; any other value is kept.
- **Updates now install without a button.** If you had update checks off, they stay off, and **Check now** still works.
- **AI features** (AI cleanup, AI notes, Create AI notes, Ask AI, AI subject) need a Groq key and the AI cleanup switch. Without them Murmur works fully offline.
- **Installer warning.** The installer is not code-signed yet, so SmartScreen may warn. Choose **More info > Run anyway**.
