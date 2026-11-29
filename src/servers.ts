import { LocalStorage } from "@raycast/api";

export type Server = {
  id: string;
  name: string;
  host: string;
  username: string;
  port: number;
  identityFile?: string;
};

const STORAGE_KEY = "ssh-servers";

export async function getServers(): Promise<Server[]> {
  const stored = await LocalStorage.getItem<string>(STORAGE_KEY);
  if (!stored) return [];
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? (parsed as Server[]) : [];
  } catch {
    return [];
  }
}

export async function saveServer(server: Server): Promise<void> {
  const servers = await getServers();
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify([...servers.filter((item) => item.id !== server.id), server]));
}

export async function removeServer(id: string): Promise<void> {
  await LocalStorage.setItem(STORAGE_KEY, JSON.stringify((await getServers()).filter((server) => server.id !== id)));
}
