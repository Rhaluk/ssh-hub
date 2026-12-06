# SSH Hub – Raycast Extension

A Raycast extension to quickly connect to servers over SSH, run saved commands, and view basic resource status.

> **Status:** Phase 1 implementation in progress.

## Goal

Find and connect to a server with a shortcut, run saved commands safely, and see basic resource status.

## Features

### 1. Server profiles

- Add server profiles with a name, host, username, port, and optional key files.
- Private keys are copied into `~/.ssh/raycast-manager` with restrictive permissions.
- Public keys are optional. Connection details are kept in `~/.ssh/raycast-manager/servers.json`.

### 2. Quick connect

- Search servers by name in Raycast.
- The "Open in Terminal" action opens your system terminal:
- macOS: Terminal
  - Windows: Windows Terminal

> **Note:** An open SSH session cannot be moved from one app to another. The extension opens a new connection with the same settings. If the server runs `tmux`, you can resume your work there.

### 3. Saved commands

- Give commands short names, e.g. `disk`, `logs`, `restart`.
- Required values are prompted for before running.
- The command to be run is shown and must be confirmed.
- Output and exit code are displayed.

### 4. Resource view

Linux servers only:

- Online status
- CPU usage
- System RAM
- Disk usage
- Connection latency

Refreshes every 10–30 seconds while the view is open. The extension does not send continuous or unbounded requests to servers.

### 5. macOS and Windows support

The connection and terminal-opening flow will be verified separately on both operating systems. In the first phase, metrics are limited to Linux servers.

## Security and data storage

- Private SSH keys are copied into `~/.ssh/raycast-manager` (`0700` directory, `0600` private key).
- Server profiles are stored in `~/.ssh/raycast-manager/servers.json` (`0600`), format `{ "version": 1, "servers": [...] }`. Keys go to `~/.ssh/raycast-manager/keys/`. Old Raycast LocalStorage data is migrated automatically on first run.
- SSH passwords are not saved. OpenSSH prompts for key passphrases in Terminal.

## Roadmap

| Phase | Scope |
| ----- | ----- |
| 1 | Add server profiles, search, open in Terminal (macOS) |
| 2 | CPU, RAM, and disk metrics on Linux servers; offline and failed-connection states |
| 3 | Named commands, variable fields, preview before run, output display |
| 4 | History graphs, alerts, GPU metrics, remote macOS/Windows metrics (if requested) |

## Requirements

- [Raycast](https://www.raycast.com/) 1.26.0 or later
- Node.js 20.15 or later
- npm 7 or later
- OpenSSH client (`ssh`) and a `~/.ssh/config` file

## Development

```bash
npm install
npm run dev     # ray develop: connects to Raycast, reloads on change
npm run lint
npm run build   # compiles to dist/
```

## Project structure

```
.
├── assets/
│   └── extension-icon.png   # 512x512 extension icon
├── src/
│   ├── ssh.tsx              # Saved server list and connect action
│   ├── add-server.tsx       # Add server form
│   ├── resources.tsx        # Live CPU/RAM/disk view over SSH
│   ├── server-form.tsx      # Add/edit server form
│   └── servers.ts           # File storage (servers.json + keys/)
├── package.json             # Extension manifest: commands, permissions, dependencies
├── tsconfig.json
└── .eslintrc.json
```

## Resources

- [Raycast API Documentation](https://developers.raycast.com/)
- [Create your first extension](https://developers.raycast.com/basics/create-your-first-extension)
- [Raycast security information](https://developers.raycast.com/information/security)
- [Raycast Extensions repository](https://github.com/raycast/extensions) (examples)


## Icons

- `mdi:server` and `mdi:server-plus` from Iconify / Material Design Icons (Pictogrammers), Apache-2.0.
- Sources: https://icon-sets.iconify.design/mdi/server/ and https://icon-sets.iconify.design/mdi/server-plus/
