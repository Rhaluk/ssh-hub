import { Action, ActionPanel, Alert, confirmAlert, Icon, List, showToast, Toast } from "@raycast/api";
import { spawn } from "node:child_process";
import { getServers, removeServer, Server } from "./servers";
import { useEffect, useState } from "react";

function connect(server: Server) {
  const args = ["-p", String(server.port)];
  if (server.identityFile) args.push("-i", server.identityFile);
  args.push(`${server.username}@${server.host}`);
  const command = `ssh ${args.map((arg) => `'${arg.replaceAll("'", "'\\''")}'`).join(" ")}`;
  const appleScript = `tell application "Terminal" to do script "${command.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
  const child = spawn("/usr/bin/osascript", ["-e", appleScript], { detached: true, stdio: "ignore" });
  child.on("error", (error) => void showToast({ style: Toast.Style.Failure, title: "Could not open Terminal", message: error.message }));
  child.unref();
}

export default function SSH() {
  const [servers, setServers] = useState<Server[]>([]);
  const [loading, setLoading] = useState(true);
  async function refresh() { setServers(await getServers()); setLoading(false); }
  useEffect(() => { void refresh(); }, []);

  async function deleteServer(server: Server) {
    const confirmed = await confirmAlert({ title: `Delete ${server.name}?`, message: "This removes the saved connection details from Raycast.", primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive } });
    if (!confirmed) return;
    await removeServer(server.id);
    await refresh();
    await showToast({ style: Toast.Style.Success, title: "Server removed" });
  }

  return (
    <List isLoading={loading} searchBarPlaceholder="Filter saved SSH servers...">
      {servers.map((server) => (
        <List.Item key={server.id} title={server.name} subtitle={`${server.username}@${server.host}:${server.port}`} icon="ssh-server.png" actions={
          <ActionPanel>
            <Action title="Connect in Terminal" icon="ssh-server.png" onAction={() => connect(server)} />
            <Action title="Delete Server" icon={Icon.Trash} style={Action.Style.Destructive} onAction={() => void deleteServer(server)} />
          </ActionPanel>
        } />
      ))}
      {!loading && servers.length === 0 && <List.EmptyView title="No saved servers" description="Use “Add SSH Server” to create your first connection." icon={Icon.Terminal} />}
    </List>
  );
}
