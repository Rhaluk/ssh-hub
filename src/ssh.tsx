import {
  Action,
  Color,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
  Detail,
  Clipboard,
  open,
  closeMainWindow,
} from "@raycast/api";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { useEffect, useState } from "react";
import { DATA_DIR, getServers, removeServer, Server, sshArgs } from "./servers";
import { ResourceUsage } from "./resources";
import { ServerForm } from "./server-form";

const execFileAsync = promisify(execFile);

async function openTerminal(server: Server) {
  const args = sshArgs(server)
    .map((v) => `'${v.replaceAll("'", "'\\''")}'`)
    .join(" ");
  const command = `ssh ${args}`.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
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
function RunCommand({ server }: { server: Server }) {
  const { push } = useNavigation();
  async function submit({ command }: { command: string }) {
    const text = command.trim();
    if (!text) return;
    const ok = await confirmAlert({
      title: "Run remote command?",
      message: `Command to run on ${server.name}:\n\n${text}`,
      primaryAction: {
        title: "Run",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!ok) return;
    const args = sshArgs(server, text);
    const child = spawn("/usr/bin/ssh", args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "",
      error = "";
    child.stdout.setEncoding("utf8").on("data", (d: string) => {
      output += d;
    });
    child.stderr.setEncoding("utf8").on("data", (d: string) => {
      error += d;
    });
    child.on("error", (e) =>
      push(<Detail markdown={`Could not start SSH\n\n${e.message}`} />),
    );
    child.on("close", (code) =>
      push(
        <Detail
          markdown={`## ${server.name} · exit code ${code ?? "unknown"}\n\n\`\`\`text\n${(output || "(no output)").slice(0, 12000)}\n\`\`\`${error ? `\n\n### Error output\n\n\`\`\`text\n${error.slice(0, 6000)}\n\`\`\`` : ""}`}
        />,
      ),
    );
  }
  return (
    <Form
      navigationTitle={`Command · ${server.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Send Command"
            icon={Icon.Terminal}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        text={`SSH target: ${server.username}@${server.host}:${server.port}. A confirmation is shown before running.`}
      />
      <Form.TextArea id="command" title="Command" placeholder="uname -a" />
    </Form>
  );
}
export default function SSH() {
  const [servers, setServers] = useState<Server[]>([]);
  const [loading, setLoading] = useState(true);
  async function refresh() {
    setServers(await getServers());
    setLoading(false);
  }
  useEffect(() => {
    void refresh();
  }, []);
  async function del(server: Server) {
    if (
      !(await confirmAlert({
        title: `Delete ${server.name}?`,
        primaryAction: {
          title: "Delete",
          style: Alert.ActionStyle.Destructive,
        },
      }))
    )
      return;
    await removeServer(server.id);
    await refresh();
  }
  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Search servers… (Enter: connect · ⌘R: resource usage)"
    >
      {servers.map((server) => (
        <List.Item
          key={server.id}
          title={server.name}
          subtitle={`${server.username}@${server.host}:${server.port}`}
          icon="ssh-server.png"
          accessories={[
            {
              tag: { value: "⌘R Resources", color: Color.Blue },
              tooltip:
                "Press ⌘R to see live CPU, RAM and disk usage. Enter connects in Terminal.",
            },
          ]}
          actions={
            <ActionPanel>
              <Action
                title="Connect in Terminal"
                icon={Icon.Terminal}
                onAction={() => void openTerminal(server)}
              />
              <Action.Push
                title="Resource Usage"
                icon={Icon.LineChart}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
                target={<ResourceUsage server={server} />}
              />
              <Action.Push
                title="Edit Server"
                icon={Icon.Pencil}
                shortcut={{ modifiers: ["cmd"], key: "e" }}
                target={
                  <ServerForm server={server} onSaved={() => void refresh()} />
                }
              />
              <Action.Push
                title="Send Command"
                icon={Icon.Terminal}
                target={<RunCommand server={server} />}
              />
              <Action
                title="Copy Ssh Command"
                icon={Icon.CopyClipboard}
                shortcut={{ modifiers: ["cmd"], key: "c" }}
                onAction={() =>
                  void Clipboard.copy(
                    [
                      "ssh",
                      ...sshArgs(server).map(
                        (v) => `'${v.replaceAll("'", "'\\''")}'`,
                      ),
                    ].join(" "),
                  )
                }
              />
              <Action.Push
                title="Add Server"
                icon={Icon.Plus}
                shortcut={{ modifiers: ["cmd"], key: "n" }}
                target={<ServerForm onSaved={() => void refresh()} />}
              />
              <Action
                title="Open Data Folder"
                icon={Icon.Folder}
                onAction={() => void open(DATA_DIR)}
              />
              <Action
                title="Delete Server"
                icon={Icon.Trash}
                style={Action.Style.Destructive}
                onAction={() => void del(server)}
              />
            </ActionPanel>
          }
        />
      ))}
      {!loading && !servers.length && (
        <List.EmptyView
          title="No saved servers"
          description="Press ⌘N to add a server."
          icon={Icon.Terminal}
          actions={
            <ActionPanel>
              <Action.Push
                title="Add Server"
                icon={Icon.Plus}
                target={<ServerForm onSaved={() => void refresh()} />}
              />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}
