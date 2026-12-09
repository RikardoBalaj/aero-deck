# Aero Deck

A small always-on dashboard for **Claude Code**, styled like Windows Vista / 7 Frutiger Aero (glossy gel buttons, glass panels, an aurora wallpaper and liquid-orb gauges). It's made for a second monitor: it sits in a 1024×600 window at the top of that screen and can snap Spotify into the space below it.

> Unofficial fan project. Not made by or affiliated with Anthropic.

## What it shows

- **Plan usage**: how much of your 5-hour and weekly Claude limits you've used, as two liquid orbs.
- **Today**: prompts, replies, tokens and your most-used tools, plus an activity sparkline.
- **Sessions**: every running Claude Code session (CLI or desktop app), whether it's working, idle or waiting for you. Click a desktop-app session to jump straight to it.
- **Needs your approval**: answer prompts without switching to Claude:
  - **Tool permissions**: Allow / Deny.
  - **Plans**: Approve, Approve + auto-accept edits, or Keep planning with feedback.
  - **Claude's multiple-choice questions**: pick options or type your own answer.
  - **End-of-turn questions** in the desktop app ("Commit and push?"): shown with an *Open in Claude to answer* button. Claude only takes that answer from you inside the session, so Aero Deck takes you there instead of answering for you.

Every card also has *answer in Claude*, which hands the prompt back to Claude's own window.

## Requirements

- Windows 10/11 (the Spotify snapping and shortcuts are Windows-only; the dashboard itself is plain Electron).
- [Node.js](https://nodejs.org) 18+ and Claude Code.

## Install

```powershell
git clone https://github.com/RikardoBalaj/aero-deck.git
cd aero-deck
npm install
npm start
```

### Let it answer approvals (optional)

This adds three hooks to `~/.claude/settings.json`: `PermissionRequest`, `PreToolUse` for `AskUserQuestion`, and `Notification`. A backup of your settings is saved next to it first.

```powershell
node hook/install-hooks.js
```

To take them out again:

```powershell
node hook/install-hooks.js --remove
```

When Aero Deck isn't running, or you don't click within the time limit, the hook steps aside and Claude shows its normal prompt.

### Desktop shortcut and start at sign-in (optional)

```powershell
powershell -ExecutionPolicy Bypass -File scripts/install-shortcuts.ps1
```

Add `-Remove` to delete the shortcuts.

## Privacy and safety

- **Everything stays on your computer.** The app reads Claude Code's local files in `~/.claude` (session list and transcripts) to draw the dashboard.
- **Usage %**: it reads the Claude Code sign-in token from `~/.claude/.credentials.json` and sends it only to `api.anthropic.com` to fetch your usage. The token is never saved, logged or sent anywhere else. This uses the same unofficial endpoint Claude Code uses, so it may change. When that short-lived token runs out, Aero Deck renews it the way the CLI does: the refresh token goes only to Anthropic's token endpoint (`platform.claude.com`) and the new tokens are written back to the same file. You only need `claude` → `/login` again when the sign-in itself expires (every few weeks).

**Desktop app note:** the Claude desktop app keeps its own private view of `AppData\Local`. If you install Aero Deck from inside it, the shortcut and hook installers detect this and use the real folder under `AppData\Local\Packages\Claude_…\LocalCache`, so the shortcuts and hooks work outside the app too.
- **Approvals**: the hook talks to the app over `127.0.0.1` only, using a random key the app creates on each launch (`hook/secret.txt`, never committed). The app only sends a decision after you click a button; nothing on the network can approve for you.

## Files

| Path | What it does |
| --- | --- |
| `main.js` | Window, tray, Spotify snapping, opening Claude sessions |
| `collector.js` | Reads sessions, today's activity, usage and pending questions |
| `approvals.js` | Local relay that holds a prompt until you click |
| `hook/permission.js` | The Claude Code hook that asks Aero Deck |
| `hook/install-hooks.js` | Adds or removes the hooks |
| `renderer/` | The Aero UI (HTML, CSS, wallpaper) |
| `scripts/install-shortcuts.ps1` | Desktop and Startup shortcuts |

## License

MIT
