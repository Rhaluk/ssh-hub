import { spawn } from "node:child_process";
import { batchSshArgs, Server } from "./servers";

export const RUN_TIMEOUT_MS = 60_000;
export const MAX_OUTPUT = 12_000;
// Hard cap on what we keep in memory per stream.
const MAX_BUFFER = 500_000;

export type RunResult = {
  code: number | null;
  output: string;
  error: string;
  ms: number;
  timedOut: boolean;
};

/**
 * Run a command over SSH without prompting. `onUpdate` receives the output so far
 * on every chunk, so callers can show it live.
 */
export function runRemote(
  server: Server,
  command: string,
  signal: AbortSignal,
  onUpdate?: (output: string, error: string) => void,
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
    if (signal.aborted) abort();
    signal.addEventListener("abort", abort);
    child.stdout.setEncoding("utf8").on("data", (d: string) => {
      if (output.length < MAX_BUFFER) output += d;
      onUpdate?.(output, error);
    });
    child.stderr.setEncoding("utf8").on("data", (d: string) => {
      if (error.length < MAX_BUFFER) error += d;
      onUpdate?.(output, error);
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      reject(e);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      resolve({ code, output, error, ms: Date.now() - started, timedOut });
    });
  });
}
