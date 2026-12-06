import { closeMainWindow, showToast, Toast } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Server, sshArgs } from "./servers";

const execFileAsync = promisify(execFile);

/**
 * Open Terminal with an SSH session. With remoteCommand, the command runs first
 * and the session then stays open in a login shell, so you can continue there.
 */
export async function openTerminal(server: Server, remoteCommand?: string) {
  const args = (
    remoteCommand
      ? sshArgs(server, `${remoteCommand}\nexec "$SHELL" -l`, true)
      : sshArgs(server)
  )
    .map((v) => `'${v.replaceAll("'", "'\\''")}'`)
    .join(" ");
  const command = `ssh ${args}`
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("\n", "\\n");
  // If Terminal was not running, activate() opens an empty window. Reuse it.
  const script = [
    'set wasRunning to application "Terminal" is running',
    'tell application "Terminal"',
    "activate",
    "if wasRunning then",
    `do script "${command}"`,
    "else",
    "repeat 20 times",
    "if (count of windows) > 0 then exit repeat",
    "delay 0.1",
    "end repeat",
    "if (count of windows) > 0 then",
    `do script "${command}" in front window`,
    "else",
    `do script "${command}"`,
    "end if",
    "end if",
    "end tell",
  ].join("\n");
  try {
    await execFileAsync("/usr/bin/osascript", ["-e", script], {
      timeout: 15000,
    });
    await closeMainWindow();
  } catch (e) {
    const err = e as { stderr?: string; message: string };
    await showToast({
      style: Toast.Style.Failure,
      title: "Could not open Terminal",
      message: (err.stderr || err.message).trim().slice(0, 300),
    });
  }
}
