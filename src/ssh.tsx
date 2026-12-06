import {
  Action,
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
} from "@raycast/api";
import { spawn } from "node:child_process";
import { useEffect, useState } from "react";
import { DATA_DIR, getServers, removeServer, Server, sshArgs } from "./servers";
import { ResourceUsage } from "./resources";
import { ServerForm } from "./server-form";

function openTerminal(server: Server) {
  const args = sshArgs(server)
    .map((v) => `'${v.replaceAll("'", "'\\''")}'`)
    .join(" ");
  const script = `tell application "Terminal" to do script "ssh ${args.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
  const child = spawn("/usr/bin/osascript", ["-e", script], {
    detached: true,
    stdio: "ignore",
  });
  child.on(
    "error",
    (e) =>
      void showToast({
        style: Toast.Style.Failure,
        title: "Could not open Terminal",
        message: e.message,
      }),
  );
  child.unref();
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
    <List isLoading={loading} searchBarPlaceholder="Search servers…">
      {servers.map((server) => (
        <List.Item
          key={server.id}
          title={server.name}
          subtitle={`${server.username}@${server.host}:${server.port}`}
          icon="ssh-server.png"
          actions={
            <ActionPanel>
              <Action
                title="Connect in Terminal"
                icon={Icon.Terminal}
                onAction={() => openTerminal(server)}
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
              <Action.Push
                title="Resource Usage"
                icon={Icon.LineChart}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
                target={<ResourceUsage server={server} />}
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
