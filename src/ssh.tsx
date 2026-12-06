import {
  Action,
  Color,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  List,
  Clipboard,
  open,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { DATA_DIR, getServers, removeServer, Server, sshArgs } from "./servers";
import { ResourceUsage } from "./resources";
import { ServerForm } from "./server-form";
import { RunCommandForm, SavedCommandList } from "./command-views";
import { openTerminal } from "./terminal";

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
    <List
      isLoading={loading}
      searchBarPlaceholder="Search servers… (Enter: connect · ⌘R: resources · ⌘L: commands)"
    >
      {servers.map((server) => (
        <List.Item
          key={server.id}
          title={server.name}
          subtitle={`${server.username}@${server.host}:${server.port}`}
          icon="ssh-server.png"
          accessories={[
            {
              tag: { value: "⌘L Commands", color: Color.Green },
              tooltip:
                "Press ⌘L to pick a saved command and run it on this server.",
            },
            {
              tag: { value: "⌘R Resources", color: Color.Blue },
              tooltip:
                "Press ⌘R to see live CPU, RAM and disk usage. Enter connects in Terminal.",
            },
          ]}
          actions={
            <ActionPanel>
              <Action
                title="Connect in Terminal"
                icon={Icon.Terminal}
                onAction={() => void openTerminal(server)}
              />
              <Action.Push
                title="Resource Usage"
                icon={Icon.LineChart}
                shortcut={{ modifiers: ["cmd"], key: "r" }}
                target={<ResourceUsage server={server} />}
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
                title="Run Saved Command"
                icon={Icon.List}
                shortcut={{ modifiers: ["cmd"], key: "l" }}
                target={<SavedCommandList server={server} />}
              />
              <Action.Push
                title="Send Command"
                icon={Icon.Terminal}
                target={<RunCommandForm server={server} />}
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
