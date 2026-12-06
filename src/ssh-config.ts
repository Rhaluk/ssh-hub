import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { getServers, Server } from "./servers";

const SSH_DIR = join(homedir(), ".ssh");
export const SSH_CONFIG_FILE = join(SSH_DIR, "config");

type Entry = { alias: string; hostName?: string; user?: string; port?: number };

function stripQuotes(v: string) {
  return v.replace(/^"(.*)"$/, "$1");
}

/** Expand an Include pattern. Only `*` and `?` in the last path segment are supported. */
async function expandInclude(pattern: string): Promise<string[]> {
  const path = pattern.startsWith("~/")
    ? join(homedir(), pattern.slice(2))
    : isAbsolute(pattern)
      ? pattern
      : join(SSH_DIR, pattern);
  if (!/[*?]/.test(path)) return [path];
  const dir = dirname(path);
  const name = path.slice(dir.length + 1);
  if (/[*?]/.test(dir)) return [];
  const re = new RegExp(
    "^" +
      name
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*")
        .replace(/\?/g, ".") +
      "$",
  );
  try {
    return (await readdir(dir))
      .filter((f) => re.test(f))
      .sort()
      .map((f) => join(dir, f));
  } catch {
    return [];
  }
}

async function parseFile(file: string, depth: number, out: Entry[]) {
  if (depth > 5) return;
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch {
    return;
  }
  // Entries of the current Host block; null while inside a Match block or before any Host.
  let current: Entry[] | null = null;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(\S+?)(?:\s*=\s*|\s+)(.+)$/);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "include") {
      for (const p of value.split(/\s+/))
        for (const f of await expandInclude(stripQuotes(p)))
          await parseFile(f, depth + 1, out);
    } else if (key === "host") {
      current = value
        .split(/\s+/)
        .map(stripQuotes)
        .filter((a) => a && !/[*?!]/.test(a))
        .map((alias) => ({ alias }));
      out.push(...current);
    } else if (key === "match") {
      current = null;
    } else if (current) {
      for (const e of current) {
        // First value wins, like ssh.
        if (key === "hostname") e.hostName ??= stripQuotes(value);
        else if (key === "user") e.user ??= stripQuotes(value);
        else if (key === "port") e.port ??= Number(value) || undefined;
      }
    }
  }
}

/** Hosts from ~/.ssh/config. Read-only: ssh itself resolves keys, jump hosts, etc. by alias. */
export async function getConfigServers(): Promise<Server[]> {
  const entries: Entry[] = [];
  await parseFile(SSH_CONFIG_FILE, 0, entries);
  const seen = new Set<string>();
  return entries
    .filter((e) => !seen.has(e.alias) && seen.add(e.alias))
    .map((e) => ({
      id: `config:${e.alias}`,
      name: e.alias,
      host: e.hostName ?? e.alias,
      username: e.user ?? "",
      port: e.port ?? 22,
      alias: e.alias,
    }));
}

/** Saved servers first, then config hosts. */
export async function getAllServers(): Promise<Server[]> {
  const [saved, config] = await Promise.all([getServers(), getConfigServers()]);
  return [...saved, ...config];
}
