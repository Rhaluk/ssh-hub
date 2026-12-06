import { randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { DATA_DIR } from "./servers";
import { join } from "node:path";

/** serverId unset = available on every server. */
export type SavedCommand = {
  id: string;
  name: string;
  command: string;
  serverId?: string;
};

type Store = { version: 1; commands: SavedCommand[] };

export const COMMANDS_FILE = join(DATA_DIR, "commands.json");

async function write(commands: SavedCommand[]) {
  await mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  const store: Store = { version: 1, commands };
  const tmp = `${COMMANDS_FILE}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(store, null, 2) + "\n", { mode: 0o600 });
  await rename(tmp, COMMANDS_FILE);
  await chmod(COMMANDS_FILE, 0o600);
}

export async function getCommands(): Promise<SavedCommand[]> {
  try {
    const data = JSON.parse(
      await readFile(COMMANDS_FILE, "utf8"),
    ) as Partial<Store>;
    return Array.isArray(data.commands) ? data.commands : [];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
}

export async function saveCommand(
  input: Omit<SavedCommand, "id"> & { id?: string },
) {
  const commands = await getCommands();
  const command: SavedCommand = { ...input, id: input.id ?? randomUUID() };
  const index = commands.findIndex((c) => c.id === command.id);
  if (index >= 0) commands[index] = command;
  else commands.push(command);
  await write(commands);
}

export async function removeCommand(id: string) {
  await write((await getCommands()).filter((c) => c.id !== id));
}
