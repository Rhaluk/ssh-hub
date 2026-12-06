import {
  Action,
  ActionPanel,
  Alert,
  Clipboard,
  Color,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { getCommands, SavedCommand } from "../lib/commands-store";
import { MAX_OUTPUT, RUN_TIMEOUT_MS, runRemote } from "../lib/remote";
import { Server, serverTarget } from "../lib/servers";
import { getAllServers } from "../lib/ssh-config";
import { openTerminal } from "../lib/terminal";

const CONCURRENCY = 5;
const UI_THROTTLE_MS = 200;

type Job = {
  server: Server;
  state: "queued" | "running" | "done";
  output: string;
  error: string;
  code: number | null;
  ms: number;
  timedOut: boolean;
  stopped: boolean;
  failure?: string;
  startedAt?: number;
};

const newJob = (server: Server): Job => ({
  server,
  state: "queued",
  output: "",
  error: "",
  code: null,
  ms: 0,
  timedOut: false,
  stopped: false,
});

const isFailed = (j: Job) =>
  j.state === "done" &&
  (!!j.failure || j.timedOut || j.stopped || j.code !== 0);

/** Same output (ignoring trailing whitespace) = same category. */
const outputKey = (j: Job) =>
  j.output
    .split("\n")
    .map((l) => l.trimEnd())
    .join("\n")
    .trim();

const fence = (text: string) =>
  `\`\`\`text\n${text.replaceAll("```", "'''")}\n\`\`\``;

function statusText(j: Job) {
  if (j.state === "queued") return "Queued";
  if (j.state === "running") return "Running";
  if (j.failure) return "Could not start SSH";
  if (j.stopped) return "Stopped";
  if (j.timedOut) return `Timed out after ${RUN_TIMEOUT_MS / 1000}s`;
  return `Exit code ${j.code ?? "unknown"}`;
}

function jobMarkdown(j: Job, command: string) {
  let md = `## ${j.server.name}\n\n${fence(command)}\n\n**${statusText(j)}**`;
  if (j.state === "done") md += ` · ${(j.ms / 1000).toFixed(1)}s`;
  md += "\n\n";
  if (j.failure) return md + fence(j.failure);
  if (j.state === "queued") return md + "Waiting for a free slot…";
  const out = j.output.slice(0, MAX_OUTPUT);
  md += fence(
    out || (j.state === "running" ? "(no output yet)" : "(no output)"),
  );
  if (j.output.length > MAX_OUTPUT)
    md += "\n_Output truncated. Copy output for the rest._";
  if (j.error.trim())
    md += `\n\n### Error output\n\n${fence(j.error.slice(0, 6000))}`;
  return md;
}

function allResultsMarkdown(jobs: Job[], command: string) {
  return (
    `# ${command}\n\n` +
    jobs
      .map(
        (j) =>
          `## ${j.server.name} — ${statusText(j)}\n\n${fence(j.output || "(no output)")}` +
          (j.error.trim() ? `\n\nstderr:\n\n${fence(j.error)}` : ""),
      )
      .join("\n\n")
  );
}

export function MultiRunResults({
  servers,
  command,
}: {
  servers: Server[];
  command: string;
}) {
  const jobs = useRef<Record<string, Job>>({});
  const controller = useRef<AbortController | undefined>(undefined);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [, setTick] = useState(0);

  // Throttled re-render so streaming output does not redraw on every chunk.
  const bump = useCallback(() => {
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = undefined;
      setTick((t) => t + 1);
    }, UI_THROTTLE_MS);
  }, []);

  const run = useCallback(
    async (targets: Server[]) => {
      controller.current?.abort();
      const ctl = new AbortController();
      controller.current = ctl;
      for (const s of targets) jobs.current[s.id] = newJob(s);
      setTick((t) => t + 1);

      let next = 0;
      const worker = async () => {
        while (next < targets.length && !ctl.signal.aborted) {
          const job = jobs.current[targets[next++].id];
          job.state = "running";
          job.startedAt = Date.now();
          bump();
          try {
            const r = await runRemote(
              job.server,
              command,
              ctl.signal,
              (o, e) => {
                job.output = o;
                job.error = e;
                bump();
              },
            );
            Object.assign(job, r);
          } catch (e) {
            job.failure = e instanceof Error ? e.message : String(e);
          }
          job.stopped = ctl.signal.aborted;
          job.state = "done";
          bump();
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, targets.length) }, worker),
      );
      // Anything never started because of Stop All.
      for (const s of targets) {
        const j = jobs.current[s.id];
        if (j.state === "queued") {
          j.state = "done";
          j.stopped = true;
        }
      }
      if (controller.current === ctl) setTick((t) => t + 1);
    },
    [command, bump],
  );

  useEffect(() => {
    void run(servers);
    return () => {
      controller.current?.abort();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [run, servers]);

  const stop = () => {
    controller.current?.abort();
    setTick((t) => t + 1);
  };

  // Keep the order the user picked.
  const all = servers.map((s) => jobs.current[s.id]).filter(Boolean);
  const active = all.filter((j) => j.state !== "done");
  const failed = all.filter(isFailed);
  const groups = new Map<string, Job[]>();
  for (const j of all) {
    if (j.state !== "done" || isFailed(j)) continue;
    const key = outputKey(j);
    groups.set(key, [...(groups.get(key) ?? []), j]);
  }
  const sortedGroups = [...groups.entries()].sort(
    (a, b) => b[1].length - a[1].length,
  );
  const running = active.length > 0;

  const renderItem = (j: Job) => {
    const icon =
      j.state === "queued"
        ? { source: Icon.Clock, tintColor: Color.SecondaryText }
        : j.state === "running"
          ? { source: Icon.CircleProgress, tintColor: Color.Blue }
          : isFailed(j)
            ? { source: Icon.XMarkCircle, tintColor: Color.Red }
            : { source: Icon.CheckCircle, tintColor: Color.Green };
    return (
      <List.Item
        key={j.server.id}
        title={j.server.name}
        subtitle={serverTarget(j.server)}
        icon={icon}
        accessories={[
          { text: statusText(j) },
          ...(j.state === "done"
            ? [{ text: `${(j.ms / 1000).toFixed(1)}s` }]
            : []),
        ]}
        detail={<List.Item.Detail markdown={jobMarkdown(j, command)} />}
        actions={
          <ActionPanel>
            <Action
              title="Continue in Terminal"
              icon={Icon.Terminal}
              onAction={() => void openTerminal(j.server, command)}
            />
            <Action
              title="Copy Output"
              icon={Icon.CopyClipboard}
              shortcut={{ modifiers: ["cmd"], key: "c" }}
              onAction={() => void Clipboard.copy(j.output)}
            />
            <Action
              title="Copy All Results"
              icon={Icon.CopyClipboard}
              shortcut={{ modifiers: ["cmd", "shift"], key: "c" }}
              onAction={() =>
                void Clipboard.copy(allResultsMarkdown(all, command))
              }
            />
            {running && (
              <Action
                title="Stop All"
                icon={Icon.Stop}
                shortcut={{ modifiers: ["cmd"], key: "." }}
                onAction={stop}
              />
            )}
            <Action
              title="Run Again on All"
              icon={Icon.ArrowClockwise}
              shortcut={{ modifiers: ["cmd"], key: "r" }}
              onAction={() => void run(servers)}
            />
            {failed.length > 0 && (
              <Action
                title="Run Again on Failed"
                icon={Icon.ArrowClockwise}
                shortcut={{ modifiers: ["cmd", "shift"], key: "r" }}
                onAction={() => void run(failed.map((f) => f.server))}
              />
            )}
          </ActionPanel>
        }
      />
    );
  };

  return (
    <List
      isLoading={running}
      isShowingDetail
      navigationTitle={`Run on ${servers.length} servers`}
      searchBarPlaceholder="Filter servers…"
    >
      {active.length > 0 && (
        <List.Section title={`Running (${active.length})`}>
          {active.map(renderItem)}
        </List.Section>
      )}
      {failed.length > 0 && (
        <List.Section title={`Failed (${failed.length})`}>
          {failed.map(renderItem)}
        </List.Section>
      )}
      {sortedGroups.map(([key, group], i) => (
        <List.Section
          key={key + i}
          title={`Output ${i + 1} · ${group.length} server${group.length > 1 ? "s" : ""}`}
          subtitle={key.split("\n")[0].slice(0, 80) || "(no output)"}
        >
          {group.map(renderItem)}
        </List.Section>
      ))}
    </List>
  );
}

/** Pick servers and a command, then run it everywhere at once. */
export function MultiRunForm({
  command: initialCommand = "",
  preselect = [],
}: {
  command?: string;
  preselect?: string[];
}) {
  const { push } = useNavigation();
  const [servers, setServers] = useState<Server[]>();
  const [saved, setSaved] = useState<SavedCommand[]>([]);
  const [command, setCommand] = useState(initialCommand);
  const [savedId, setSavedId] = useState("none");

  useEffect(() => {
    void getAllServers().then(setServers);
    void getCommands().then(setSaved);
  }, []);

  async function submit(values: { serverIds: string[]; all: boolean }) {
    const text = command.trim();
    const targets = (servers ?? []).filter(
      (s) => values.all || values.serverIds.includes(s.id),
    );
    if (!text) {
      await showToast({ style: Toast.Style.Failure, title: "Enter a command" });
      return;
    }
    if (!targets.length) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Select at least one server",
      });
      return;
    }
    const names = targets.map((s) => s.name);
    const ok = await confirmAlert({
      title: `Run on ${targets.length} server${targets.length > 1 ? "s" : ""}?`,
      message: `${names.slice(0, 8).join(", ")}${names.length > 8 ? ` and ${names.length - 8} more` : ""}\n\n${text}`,
      primaryAction: { title: "Run", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;
    push(<MultiRunResults servers={targets} command={text} />);
  }

  return (
    <Form
      isLoading={!servers}
      navigationTitle="Run on Multiple Servers"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Run on Servers"
            icon={Icon.Play}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="saved"
        title="Saved Command"
        value={savedId}
        onChange={(id) => {
          setSavedId(id);
          const found = saved.find((c) => c.id === id);
          if (found) setCommand(found.command);
        }}
      >
        <Form.Dropdown.Item value="none" title="Type a command below" />
        {saved.map((c) => (
          <Form.Dropdown.Item key={c.id} value={c.id} title={c.name} />
        ))}
      </Form.Dropdown>
      <Form.TextArea
        id="command"
        title="Command"
        placeholder="uptime"
        value={command}
        onChange={setCommand}
      />
      <Form.Separator />
      <Form.Checkbox id="all" label="All servers" defaultValue={false} />
      <Form.TagPicker id="serverIds" title="Servers" defaultValue={preselect}>
        {servers?.map((s) => (
          <Form.TagPicker.Item key={s.id} value={s.id} title={s.name} />
        ))}
      </Form.TagPicker>
      <Form.Description
        text={`Runs on up to ${CONCURRENCY} servers at a time and shows output live. Outputs that match are grouped together. Keys with a passphrase need ssh-agent.`}
      />
    </Form>
  );
}
