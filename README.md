# SSH Hub – Raycast Extension

A Raycast extension to quickly connect to servers over SSH, run saved commands, and view basic resource status.

> **Status:** Planning. The features below describe the target first release and are not implemented yet.

## Goal

Find and connect to a server with a shortcut, run saved commands safely, and see basic resource status.

## Features

### 1. Server profiles

- Import servers from your existing OpenSSH config (`~/.ssh/config`).
- Give servers short names (e.g. `prod`, `gpu-1`), tags, and favorites.
- Connection settings come from your existing SSH configuration wherever possible. The extension does not keep its own connection settings.

### 2. Quick connect

- Search servers by name in Raycast.
- The "Open in Terminal" action opens your system terminal:
  - macOS: Terminal or iTerm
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

- Private SSH keys are **not** copied into the extension's folder.
- Keys and authentication stay in your OpenSSH configuration and key manager.
- Server names, tags, and command templates are stored in Raycast's local encrypted storage.

## Roadmap

| Phase | Scope |
| ----- | ----- |
| 1 | Import server list, search, open in terminal (macOS and Windows) |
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
│   └── index.tsx            # Template command for now
├── package.json             # Extension manifest: commands, permissions, dependencies
├── tsconfig.json
└── .eslintrc.json
```

## Resources

- [Raycast API Documentation](https://developers.raycast.com/)
- [Create your first extension](https://developers.raycast.com/basics/create-your-first-extension)
- [Raycast security information](https://developers.raycast.com/information/security)
- [Raycast Extensions repository](https://github.com/raycast/extensions) (examples)
