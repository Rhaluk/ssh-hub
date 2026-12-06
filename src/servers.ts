import { LocalStorage } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join } from "node:path";

export type Server = {
  id: string;
  name: string;
  host: string;
  username: string;
  port: number;
  identityFile?: string;
  publicKeyFile?: string;
  /** Set for hosts read from ~/.ssh/config: ssh connects by this alias. */
  alias?: string;
};

type Store = { version: 1; servers: Server[] };

/** All extension data lives here: servers.json + keys/. */
export const DATA_DIR = join(homedir(), ".ssh", "raycast-manager");
export const SERVERS_FILE = join(DATA_DIR, "servers.json");
export const KEYS_DIR = join(DATA_DIR, "keys");
const LEGACY_STORAGE_KEY = "ssh-servers";

async function ensureDir(dir: string) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
}

async function readLegacy(): Promise<Server[]> {
  const stored = await LocalStorage.getItem<string>(LEGACY_STORAGE_KEY);
  if (!stored) return [];
  try {
    const value: unknown = JSON.parse(stored);
    return Array.isArray(value) ? (value as Server[]) : [];
  } catch {
    return [];
  }
}

async function writeStore(servers: Server[]) {
  await ensureDir(DATA_DIR);
  const store: Store = { version: 1, servers };
  const tmp = `${SERVERS_FILE}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(store, null, 2) + "\n", { mode: 0o600 });
  await rename(tmp, SERVERS_FILE);
  await chmod(SERVERS_FILE, 0o600);
}

export async function getServers(): Promise<Server[]> {
  let raw: string;
  try {
    raw = await readFile(SERVERS_FILE, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    // First run: migrate from Raycast LocalStorage.
    const legacy = await readLegacy();
    if (legacy.length) {
      await writeStore(legacy);
      await LocalStorage.removeItem(LEGACY_STORAGE_KEY);
    }
    return legacy;
  }
  const data = JSON.parse(raw) as Partial<Store> | Server[];
  const list = Array.isArray(data) ? data : data.servers;
  return Array.isArray(list) ? list : [];
}

export async function saveServer(server: Server): Promise<void> {
  const servers = await getServers();
  const index = servers.findIndex((s) => s.id === server.id);
  if (index >= 0) servers[index] = server;
  else servers.push(server);
  await writeStore(servers);
}

function insideDataDir(path?: string) {
  return !!path && path.startsWith(DATA_DIR + "/");
}

export async function removeServer(id: string): Promise<void> {
  const servers = await getServers();
  const target = servers.find((s) => s.id === id);
  await writeStore(servers.filter((s) => s.id !== id));
  if (!target) return;
  const stillUsed = new Set(
    servers
      .filter((s) => s.id !== id)
      .flatMap((s) => [s.identityFile, s.publicKeyFile]),
  );
  for (const file of [target.identityFile, target.publicKeyFile]) {
    if (insideDataDir(file) && !stillUsed.has(file))
      await rm(file!, { force: true });
  }
}

/** Copy a key into KEYS_DIR with safe permissions; returns the new path. */
export async function importKey(
  source: string,
  isPublic: boolean,
): Promise<string> {
  if (!(await lstat(source)).isFile()) throw new Error("Not a file");
  await ensureDir(DATA_DIR);
  await ensureDir(KEYS_DIR);
  const dest = join(KEYS_DIR, `${randomUUID()}-${basename(source)}`);
  await copyFile(source, dest);
  await chmod(dest, isPublic ? 0o644 : 0o600);
  return dest;
}

export async function deleteKeyIfOwned(path?: string) {
  if (insideDataDir(path)) await rm(path!, { force: true });
}

export function sshArgs(server: Server, remoteCommand?: string, tty = false) {
  const args = ["-o", "ConnectTimeout=10"];
  if (server.alias) {
    // Port, user, keys and jump hosts come from ~/.ssh/config.
    if (tty) args.push("-t");
    args.push(server.alias);
  } else {
    args.push("-p", String(server.port));
    if (server.identityFile)
      args.push("-i", server.identityFile, "-o", "IdentitiesOnly=yes");
    if (tty) args.push("-t");
    args.push(`${server.username}@${server.host}`);
  }
  if (remoteCommand) args.push(remoteCommand);
  return args;
}

/** user@host:port for display. */
export function serverTarget(server: Server) {
  const user = server.username ? `${server.username}@` : "";
  return `${user}${server.host}:${server.port}`;
}

const CONTROL_DIR = join(DATA_DIR, "cm");

/**
 * Non-interactive SSH args for background calls: never prompts, and reuses one
 * connection for 120s so only the first call pays the handshake.
 */
export function batchSshArgs(server: Server, remoteCommand: string) {
  mkdirSync(CONTROL_DIR, { recursive: true, mode: 0o700 });
  return [
    "-o",
    "BatchMode=yes",
    "-o",
    "GSSAPIAuthentication=no",
    "-o",
    "ControlMaster=auto",
    "-o",
    `ControlPath=${join(CONTROL_DIR, "%C")}`,
    "-o",
    "ControlPersist=120",
    ...sshArgs(server, remoteCommand),
  ];
}
