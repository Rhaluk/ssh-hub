# SSH Hub – Raycast Extension

Connect to saved SSH servers, run saved commands, and watch server resource usage without leaving Raycast.

## Commands

| Command | What it does |
| ------- | ------------ |
| **SSH** | List saved servers. Enter connects in Terminal. |
| **Add Server** | Save a server: name, host, username, port, optional private and public key. |
| **Quick Command** | List saved commands. Pick one, pick a server, confirm, see the result. |
| **Save Command** | Save a command with a name for quick execution. |
| **Run on Multiple Servers** | Run one command on many servers at once, see output live, grouped by result. |

## Shortcuts in the SSH list

| Shortcut | Action |
| -------- | ------ |
| Enter | Connect in Terminal |
| ⌘R | Resource usage (CPU, RAM, swap, disk, load, uptime, latency) |
| ⌘L | Run a saved command on the selected server |
| ⌘E | Edit server |
| ⌘M | Run a command on multiple servers (this server preselected) |
| ⌘N | Add server |
| ⌘C | Copy the `ssh` command |

Each server row shows **⌘L Commands** and **⌘R Resources** tags as a reminder.

## Features

### Server profiles

- Name, host, username, port, optional private and public key.
- Keys are copied into `~/.ssh/raycast-manager/keys/` with safe permissions.
- Editing a server keeps its current key unless you pick a new one.

### SSH config hosts

- Hosts from `~/.ssh/config` appear in the SSH list under **SSH Config**, next to your saved servers. `Include` files are followed (`*` and `?` in the file name).
- Wildcard patterns (`Host *`, `Host *.example.com`, `!pattern`) and `Match` blocks are skipped.
- Connections use `ssh <alias>`, so keys, `ProxyJump`, ports and every other option in your config apply.
- Config hosts are read-only in the extension. Use **Open SSH Config** to edit the file.
- Config hosts work with Connect, Resource Usage, saved commands and Send Command. Resource Usage and background runs need a key that does not ask for a passphrase.

### Quick connect

- Search servers by name; Enter opens a new Terminal window running `ssh` with the saved settings (macOS Terminal).
- An open SSH session cannot be moved from one app to another. If the server runs `tmux`, you can resume your work there.

### Saved commands

- **Save Command** takes a name and a command. Commands are not tied to a server: you choose the server when you run one.
- From **Quick Command**: pick a command, then a server. From the SSH list: ⌘L runs the chosen command on that server directly.
- The command and target are shown and must be confirmed before running.
- The result view shows output, exit code and run time, with these actions:
  - **Continue in Terminal**: runs the command in Terminal, then keeps the session open in a login shell.
  - **Run Again** (⌘R), **Copy Output** (⌘C), **Save Command** (⌘S, for commands typed by hand).
- Runs time out after 60 seconds. Output over 12,000 characters is truncated.

### Run on multiple servers

- Pick a command (type one or choose a saved command) and servers: tick **All servers** or choose some. Saved servers and `~/.ssh/config` hosts both work.
- Also reachable with ⌘M from the SSH list (current server preselected) and from Quick Command (command prefilled).
- Runs on up to 5 servers at a time. Output streams live into the detail pane of each server.
- Results are grouped into categories: **Running**, **Failed** (non-zero exit, timeout, could not connect, stopped), and one **Output N** section for each distinct output. Servers that print the same output land in the same section, so differences stand out.
- Actions: **Continue in Terminal** (on that server), **Copy Output** (⌘C), **Copy All Results** (⇧⌘C), **Stop All** (⌘.), **Run Again on All** (⌘R), **Run Again on Failed** (⇧⌘R).
- A confirmation lists the servers and the command before anything runs. Same 60 second timeout per server.

### Resource view

Linux servers only. Shows CPU, RAM, swap, disk `/`, load average, uptime, OS and latency. Refreshes every 15 seconds while the view is open, using one read-only SSH call per refresh.

### Background SSH calls

Resource view and command runs never prompt (`BatchMode=yes`) and reuse one SSH connection for 120 seconds (`ControlMaster`), so only the first call pays the handshake. Keys with a passphrase must be loaded into `ssh-agent` (`ssh-add`), or use **Connect in Terminal** / **Continue in Terminal**.

## Data and security

Everything lives in `~/.ssh/raycast-manager/` (directory `0700`):

| Path | Content |
| ---- | ------- |
| `servers.json` | Servers, `{ "version": 1, "servers": [...] }` (`0600`) |
| `commands.json` | Saved commands, `{ "version": 1, "commands": [...] }` (`0600`) |
| `keys/` | Copied private keys (`0600`) and public keys (`0644`) |
| `cm/` | Temporary SSH connection sockets |

- Deleting a server also deletes its copied key files, unless another server uses them.
- Data from older versions (Raycast LocalStorage) is migrated to `servers.json` on first run.
- SSH passwords are never saved. OpenSSH asks for key passphrases in Terminal.

## Roadmap

| Phase | Scope | Status |
| ----- | ----- | ------ |
| 1 | Server profiles, search, open in Terminal (macOS) | Done |
| 2 | CPU, RAM, disk metrics on Linux servers, failed-connection state | Done |
| 3 | Saved commands, confirmation, output display, continue in Terminal | Done |
| 4 | Command variables, history graphs, alerts, GPU metrics, Windows Terminal | Planned |

## Requirements

- [Raycast](https://www.raycast.com/) 1.26.0 or later (macOS)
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
├── assets/                    # Extension and command icons
├── src/
│   ├── ssh.tsx                # SSH: saved servers + SSH config hosts list
│   ├── add-server.tsx         # Add Server
│   ├── quick-command.tsx      # Quick Command
│   ├── save-command.tsx       # Save Command
│   ├── run-multi.tsx          # Run on Multiple Servers
│   ├── views/                 # Screens shared by the commands
│   │   ├── server-form.tsx    #   Add/edit server form
│   │   ├── command-views.tsx  #   Saved commands, run + result views
│   │   ├── multi-run.tsx      #   Multi-server form + live grouped results
│   │   └── resources.tsx      #   Live CPU/RAM/disk view
│   └── lib/                   # No UI
│       ├── servers.ts         #   servers.json + keys/, SSH args
│       ├── ssh-config.ts      #   ~/.ssh/config parser
│       ├── commands-store.ts  #   commands.json
│       ├── remote.ts          #   Non-interactive SSH run with live output
│       └── terminal.ts        #   Open Terminal / continue in Terminal
├── package.json               # Extension manifest
├── CHANGELOG.md
├── tsconfig.json
└── .eslintrc.json
```

Raycast builds one command from each top-level `src/<command-name>.tsx`, so those files stay at the top of `src/`.

## Resources

- [Raycast API Documentation](https://developers.raycast.com/)
- [Create your first extension](https://developers.raycast.com/basics/create-your-first-extension)
- [Raycast security information](https://developers.raycast.com/information/security)
- [Raycast Extensions repository](https://github.com/raycast/extensions) (examples)


## Icons

- `mdi:console-network` (extension icon), `mdi:server` and `mdi:server-plus` from Iconify / Material Design Icons (Pictogrammers), Apache-2.0.
- Sources: https://icon-sets.iconify.design/mdi/console-network/, https://icon-sets.iconify.design/mdi/server/ and https://icon-sets.iconify.design/mdi/server-plus/
