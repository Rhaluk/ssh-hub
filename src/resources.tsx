import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import { spawn } from "node:child_process";
import { useCallback, useEffect, useRef, useState } from "react";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR, Server, sshArgs } from "./servers";

const CONTROL_DIR = join(DATA_DIR, "cm");

const REFRESH_MS = 15_000;
const TIMEOUT_MS = 30_000;
const CPU_SAMPLE_MS = 500;

// One SSH round trip. Linux only. Read-only commands.
const REMOTE_SCRIPT = [
  "export LC_ALL=C",
  "head -n1 /proc/stat",
  "sleep 0.5",
  "head -n1 /proc/stat",
  "echo '#mem'",
  "grep -E '^(MemTotal|MemAvailable|SwapTotal|SwapFree):' /proc/meminfo",
  "echo '#disk'",
  "df -Pk / | tail -n1",
  "echo '#load'",
  "cat /proc/loadavg",
  "echo '#uptime'",
  "cat /proc/uptime",
  "echo '#cpus'",
  "nproc",
  "echo '#os'",
  "uname -sr",
].join("; ");

type Metrics = {
  cpuPercent: number;
  cpus: number;
  load: [number, number, number];
  memUsed: number;
  memTotal: number;
  swapUsed: number;
  swapTotal: number;
  diskUsed: number;
  diskTotal: number;
  uptimeSeconds: number;
  os: string;
  latencyMs: number;
};

function cpuTimes(line: string) {
  const n = line.trim().split(/\s+/).slice(1).map(Number);
  const idle = (n[3] ?? 0) + (n[4] ?? 0);
  return { idle, total: n.reduce((a, b) => a + b, 0) };
}

function parse(output: string, elapsedMs: number): Metrics {
  const lines = output.split("\n");
  const [stat1, stat2] = lines.filter((l) => l.startsWith("cpu "));
  if (!stat1 || !stat2)
    throw new Error("Not a Linux server (/proc/stat not found).");
  const a = cpuTimes(stat1);
  const b = cpuTimes(stat2);
  const totalDelta = b.total - a.total;
  const cpuPercent =
    totalDelta > 0 ? (1 - (b.idle - a.idle) / totalDelta) * 100 : 0;

  const section = (name: string) => {
    const start = lines.indexOf(`#${name}`);
    if (start < 0) return [];
    const end = lines.findIndex((l, i) => i > start && l.startsWith("#"));
    return lines.slice(start + 1, end < 0 ? undefined : end).filter(Boolean);
  };
  const mem: Record<string, number> = {};
  for (const l of section("mem")) {
    const m = l.match(/^(\w+):\s+(\d+)/);
    if (m) mem[m[1]] = Number(m[2]) * 1024;
  }
  const disk = (section("disk")[0] ?? "").trim().split(/\s+/);
  const load = (section("load")[0] ?? "0 0 0")
    .split(/\s+/)
    .slice(0, 3)
    .map(Number) as [number, number, number];

  return {
    cpuPercent: Math.max(0, Math.min(100, cpuPercent)),
    cpus: Number(section("cpus")[0]) || 1,
    load,
    memTotal: mem.MemTotal ?? 0,
    memUsed: (mem.MemTotal ?? 0) - (mem.MemAvailable ?? 0),
    swapTotal: mem.SwapTotal ?? 0,
    swapUsed: (mem.SwapTotal ?? 0) - (mem.SwapFree ?? 0),
    diskTotal: Number(disk[1]) * 1024 || 0,
    diskUsed: Number(disk[2]) * 1024 || 0,
    uptimeSeconds: Number((section("uptime")[0] ?? "0").split(/\s+/)[0]) || 0,
    os: section("os")[0] ?? "unknown",
    latencyMs: Math.max(0, Math.round(elapsedMs - CPU_SAMPLE_MS)),
  };
}

function fetchMetrics(server: Server, signal: AbortSignal): Promise<Metrics> {
  return new Promise((resolve, reject) => {
    mkdirSync(CONTROL_DIR, { recursive: true, mode: 0o700 });
    const started = Date.now();
    // BatchMode: never block on a password or passphrase prompt.
    // Reuse one SSH connection between refreshes: only the first call pays the handshake.
    const args = [
      "-o",
      "BatchMode=yes",
      "-o",
      "ControlMaster=auto",
      "-o",
      `ControlPath=${join(CONTROL_DIR, "%C")}`,
      "-o",
      "ControlPersist=120",
      ...sshArgs(server, REMOTE_SCRIPT),
    ];
    const child = spawn("/usr/bin/ssh", args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let out = "";
    let err = "";
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    const abort = () => child.kill();
    signal.addEventListener("abort", abort);
    child.stdout.setEncoding("utf8").on("data", (d: string) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d: string) => (err += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (code !== 0 && !out.includes("#os")) {
        reject(
          new Error(
            err.trim().split("\n").slice(-3).join("\n") ||
              `ssh exited with code ${code}`,
          ),
        );
        return;
      }
      try {
        resolve(parse(out, Date.now() - started));
      } catch (e) {
        reject(e);
      }
    });
  });
}

function bytes(n: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(i > 1 ? 1 : 0)} ${units[i]}`;
}

function bar(percent: number) {
  const filled = Math.round(Math.max(0, Math.min(100, percent)) / 5);
  return "█".repeat(filled) + "░".repeat(20 - filled);
}

function row(label: string, percent: number, detail: string) {
  return `| ${label} | \`${bar(percent)}\` | **${percent.toFixed(0)}%** | ${detail} |`;
}

function duration(seconds: number) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

export function ResourceUsage({ server }: { server: Server }) {
  const [metrics, setMetrics] = useState<Metrics>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date>();
  const controller = useRef<AbortController | undefined>(undefined);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    controller.current = new AbortController();
    try {
      setMetrics(await fetchMetrics(server, controller.current.signal));
      setError(undefined);
      setUpdatedAt(new Date());
    } catch (e) {
      if (!controller.current.signal.aborted)
        setError(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, [server]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), REFRESH_MS);
    return () => {
      clearInterval(timer);
      controller.current?.abort();
    };
  }, [refresh]);

  let markdown = `# ${server.name}\n\nLoading…`;
  if (metrics) {
    const m = metrics;
    markdown = [
      `# ${server.name}`,
      `\`${server.username}@${server.host}:${server.port}\``,
      "",
      "| Resource | Usage | % | Detail |",
      "| --- | --- | --- | --- |",
      row("CPU", m.cpuPercent, `${m.cpus} cores`),
      row(
        "RAM",
        m.memTotal ? (m.memUsed / m.memTotal) * 100 : 0,
        `${bytes(m.memUsed)} / ${bytes(m.memTotal)}`,
      ),
      m.swapTotal
        ? row(
            "Swap",
            (m.swapUsed / m.swapTotal) * 100,
            `${bytes(m.swapUsed)} / ${bytes(m.swapTotal)}`,
          )
        : "",
      row(
        "Disk /",
        m.diskTotal ? (m.diskUsed / m.diskTotal) * 100 : 0,
        `${bytes(m.diskUsed)} / ${bytes(m.diskTotal)}`,
      ),
      "",
      `**Load average:** ${m.load.join(" · ")}  `,
      `**Uptime:** ${duration(m.uptimeSeconds)}  `,
      `**OS:** ${m.os}  `,
      `**Latency:** ~${m.latencyMs} ms  `,
      "",
      `_Updated ${updatedAt?.toLocaleTimeString()} · refreshes every ${REFRESH_MS / 1000}s · Linux servers only_`,
    ].join("\n");
  }
  if (error) {
    markdown += `\n\n---\n### Connection failed\n\n\`\`\`text\n${error}\n\`\`\`\n\nKeys with a passphrase need to be loaded into ssh-agent (\`ssh-add\`), because no prompt is possible here.`;
  }

  return (
    <Detail
      isLoading={loading}
      navigationTitle={`Resources · ${server.name}`}
      markdown={markdown}
      actions={
        <ActionPanel>
          <Action
            title="Refresh Now"
            icon={Icon.ArrowClockwise}
            onAction={() => void refresh()}
          />
        </ActionPanel>
      }
    />
  );
}
