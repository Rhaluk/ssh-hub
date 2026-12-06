import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  confirmAlert,
  Detail,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { spawn } from "node:child_process";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getCommands,
  removeCommand,
  saveCommand,
  SavedCommand,
} from "./commands-store";
import { batchSshArgs, getServers, Server } from "./servers";
import { openTerminal } from "./terminal";

const RUN_TIMEOUT_MS = 60_000;
const MAX_OUTPUT = 12_000;

type RunResult = {
  code: number | null;
  output: string;
  error: string;
  ms: number;
  timedOut: boolean;
};

function runRemote(
  server: Server,
  command: string,
  signal: AbortSignal,
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const child = spawn("/usr/bin/ssh", batchSshArgs(server, command), {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    let error = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, RUN_TIMEOUT_MS);
    const abort = () => child.kill();
    signal.addEventListener("abort", abort);
    child.stdout.setEncoding("utf8").on("data", (d: string) => (output += d));
    child.stderr.setEncoding("utf8").on("data", (d: string) => (error += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      resolve({ code, output, error, ms: Date.now() - started, timedOut });
    });
  });
}

export async function confirmRun(server: Server, command: string) {
  return confirmAlert({
    title: "Run remote command?",
    message: `Command to run on ${server.name}:\n\n${command}`,
    primaryAction: { title: "Run", style: Alert.ActionStyle.Destructive },
  });
}

/** Runs the command on mount and shows the result. */
export function CommandResult({
  server,
  command,
  name,
}: {
  server: Server;
  command: string;
  name?: string;
}) {
  const [result, setResult] = useState<RunResult>();
  const [failure, setFailure] = useState<string>();
  const [loading, setLoading] = useState(true);
  const controller = useRef<AbortController | undefined>(undefined);

  const run = useCallback(async () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setLoading(true);
    setFailure(undefined);
    try {
      const r = await runRemote(server, command, current.signal);
      if (!current.signal.aborted) setResult(r);
    } catch (e) {
      if (!current.signal.aborted)
        setFailure(e instanceof Error ? e.message : String(e));
    } finally {
      if (!current.signal.aborted) setLoading(false);
    }
  }, [server, command]);

  useEffect(() => {
    void run();
    return () => controller.current?.abort();
  }, [run]);

  const fence = (text: string) =>
    `\`\`\`text\n${text.replaceAll("```", "'''")}\n\`\`\``;
  let markdown = `## ${name ?? "Command"} · ${server.name}\n\n${fence(command)}\n\n`;
  if (loading && !result) markdown += "Running…";
  else if (failure) markdown += `**Could not start SSH**\n\n${fence(failure)}`;
  else if (result) {
    const status = result.timedOut
      ? `timed out after ${RUN_TIMEOUT_MS / 1000}s`
      : `exit code ${result.code ?? "unknown"}`;
    markdown += `**${status}** · ${(result.ms / 1000).toFixed(1)}s\n\n`;
    markdown += fence((result.output || "(no output)").slice(0, MAX_OUTPUT));
    if (result.output.length > MAX_OUTPUT)
      markdown += `\n_Output truncated. Copy output or continue in Terminal for the rest._`;
    if (result.error.trim())
      markdown += `\n\n### Error output\n\n${fence(result.error.slice(0, 6000))}`;
    if (result.code && /Permission denied|passphrase/i.test(result.error))
      markdown += `\n\nKeys with a passphrase must be loaded into ssh-agent (\`ssh-add\`): no prompt is possible here. Use **Continue in Terminal** instead.`;
  }

  return (
    <Detail
      isLoading={loading}
      navigationTitle={`${name ?? "Command"} · ${server.name}`}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title="Continue in Terminal"
            icon={Icon.Terminal}
            onAction={() => void openTerminal(server, command)}
          />
          <Action
            title="Run Again"
            icon={Icon.ArrowClockwise}
            shortcut={{ modifiers: ["cmd"], key: "r" }}
            onAction={() => void run()}
          />
          {result && (
            <Action
              title="Copy Output"
              icon={Icon.CopyClipboard}
              shortcut={{ modifiers: ["cmd"], key: "c" }}
              onAction={() => void Clipboard.copy(result.output)}
            />
          )}
          {!name && (
            <Action.Push
              title="Save Command"
              icon={Icon.SaveDocument}
              shortcut={{ modifiers: ["cmd"], key: "s" }}
              target={
                <SavedCommandForm initial={{ command, serverId: server.id }} />
              }
            />
          )}
        </ActionPanel>
      }
    />
  );
}

/** Free-form command entry, run on one server. */
export function RunCommandForm({ server }: { server: Server }) {
  const { push } = useNavigation();
  async function submit({ command }: { command: string }) {
    const text = command.trim();
    if (!text) return;
    if (!(await confirmRun(server, text))) return;
    push(<CommandResult server={server} command={text} />);
  }
  return (
    <Form
      navigationTitle={`Command · ${server.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Run Command"
            icon={Icon.Play}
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

const ALL_SERVERS = "all";

/** Add or edit a saved command. */
export function SavedCommandForm({
  initial,
  onSaved,
}: {
  initial?: Partial<SavedCommand>;
  onSaved?: () => void;
}) {
  const { pop } = useNavigation();
  const [servers, setServers] = useState<Server[]>([]);
  useEffect(() => {
    void getServers().then(setServers);
  }, []);

  async function submit(values: {
    name: string;
    command: string;
    serverId: string;
  }) {
    const name = values.name.trim();
    const command = values.command.trim();
    if (!name || !command) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Name and command are required",
      });
      return;
    }
    await saveCommand({
      id: initial?.id,
      name,
      command,
      ...(values.serverId !== ALL_SERVERS ? { serverId: values.serverId } : {}),
    });
    await showToast({ style: Toast.Style.Success, title: "Command saved" });
    onSaved?.();
    pop();
  }

  return (
    <Form
      navigationTitle={initial?.id ? "Edit Saved Command" : "Save Command"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Command"
            icon={Icon.SaveDocument}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="name"
        title="Name"
        placeholder="disk"
        defaultValue={initial?.name}
      />
      <Form.TextArea
        id="command"
        title="Command"
        placeholder="df -h"
        defaultValue={initial?.command}
      />
      <Form.Dropdown
        id="serverId"
        title="Server"
        defaultValue={initial?.serverId ?? ALL_SERVERS}
      >
        <Form.Dropdown.Item value={ALL_SERVERS} title="All servers" />
        {servers.map((s) => (
          <Form.Dropdown.Item key={s.id} value={s.id} title={s.name} />
        ))}
      </Form.Dropdown>
      <Form.Description text="Saved to ~/.ssh/raycast-manager/commands.json. Commands that need a server are asked for it when you run them." />
    </Form>
  );
}

function ServerPicker({ command }: { command: SavedCommand }) {
  const { push } = useNavigation();
  const [servers, setServers] = useState<Server[]>();
  useEffect(() => {
    void getServers().then(setServers);
  }, []);
  return (
    <List
      isLoading={!servers}
      navigationTitle={`Run "${command.name}" on…`}
      searchBarPlaceholder="Choose a server…"
    >
      {servers?.map((server) => (
        <List.Item
          key={server.id}
          title={server.name}
          subtitle={`${server.username}@${server.host}:${server.port}`}
          icon="ssh-server.png"
          actions={
            <ActionPanel>
              <Action
                title="Run on This Server"
                icon={Icon.Play}
                onAction={async () => {
                  if (await confirmRun(server, command.command))
                    push(
                      <CommandResult
                        server={server}
                        command={command.command}
                        name={command.name}
                      />,
                    );
                }}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}

/** Saved commands. With `server`, only commands for that server (or all) are listed and run there. */
export function SavedCommandList({ server }: { server?: Server }) {
  const { push } = useNavigation();
  const [commands, setCommands] = useState<SavedCommand[]>();
  const [servers, setServers] = useState<Server[]>([]);

  const refresh = useCallback(async () => {
    const [c, s] = await Promise.all([getCommands(), getServers()]);
    setCommands(
      server ? c.filter((x) => !x.serverId || x.serverId === server.id) : c,
    );
    setServers(s);
  }, [server]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function run(command: SavedCommand) {
    const target = server ?? servers.find((s) => s.id === command.serverId);
    if (!target) {
      push(<ServerPicker command={command} />);
      return;
    }
    if (await confirmRun(target, command.command))
      push(
        <CommandResult
          server={target}
          command={command.command}
          name={command.name}
        />,
      );
  }

  async function del(command: SavedCommand) {
    if (
      !(await confirmAlert({
        title: `Delete "${command.name}"?`,
        primaryAction: {
          title: "Delete",
          style: Alert.ActionStyle.Destructive,
        },
      }))
    )
      return;
    await removeCommand(command.id);
    await refresh();
  }

  const add = (
    <Action.Push
      title="Save Command"
      icon={Icon.Plus}
      shortcut={{ modifiers: ["cmd"], key: "n" }}
      target={
        <SavedCommandForm
          initial={{ serverId: server?.id }}
          onSaved={() => void refresh()}
        />
      }
    />
  );

  return (
    <List
      isLoading={!commands}
      navigationTitle={server ? `Commands · ${server.name}` : "Quick Commands"}
      searchBarPlaceholder="Search saved commands…"
    >
      {commands?.map((command) => {
        const bound = servers.find((s) => s.id === command.serverId);
        return (
          <List.Item
            key={command.id}
            title={command.name}
            subtitle={command.command.split("\n")[0]}
            icon={Icon.Terminal}
            accessories={[
              {
                text:
                  bound?.name ??
                  (command.serverId ? "Missing server" : "All servers"),
              },
            ]}
            actions={
              <ActionPanel>
                <Action
                  title={
                    server || bound ? "Run Command" : "Choose Server and Run"
                  }
                  icon={Icon.Play}
                  onAction={() => void run(command)}
                />
                {add}
                <Action.Push
                  title="Edit Command"
                  icon={Icon.Pencil}
                  shortcut={{ modifiers: ["cmd"], key: "e" }}
                  target={
                    <SavedCommandForm
                      initial={command}
                      onSaved={() => void refresh()}
                    />
                  }
                />
                <Action
                  title="Delete Command"
                  icon={Icon.Trash}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["ctrl"], key: "x" }}
                  onAction={() => void del(command)}
                />
              </ActionPanel>
            }
          />
        );
      })}
      {commands && !commands.length && (
        <List.EmptyView
          title="No saved commands"
          description="Press ⌘N to save one."
          icon={Icon.Terminal}
          actions={<ActionPanel>{add}</ActionPanel>}
        />
      )}
    </List>
  );
}
