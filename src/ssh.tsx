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
import {
  DATA_DIR,
  removeServer,
  Server,
  serverTarget,
  sshArgs,
} from "./lib/servers";
import { getAllServers, SSH_CONFIG_FILE } from "./lib/ssh-config";
import { ResourceUsage } from "./views/resources";
import { ServerForm } from "./views/server-form";
import { RunCommandForm, SavedCommandList } from "./views/command-views";
import { openTerminal } from "./lib/terminal";
import { MultiRunForm } from "./views/multi-run";

export default function SSH() {
  const [servers, setServers] = useState<Server[]>([]);
  const [loading, setLoading] = useState(true);
  async function refresh() {
    setServers(await getAllServers());
    setLoading(false);
  }
  useEffect(() => {
    void refresh();
  }, []);
  const sections = [
    { title: "Saved Servers", items: servers.filter((s) => !s.alias) },
    { title: "SSH Config", items: servers.filter((s) => s.alias) },
  ];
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
      {sections.map(
        ({ title, items }) =>
          items.length > 0 && (
            <List.Section key={title} title={title}>
              {items.map((server) => (
                <List.Item
                  key={server.id}
                  title={server.name}
                  subtitle={serverTarget(server)}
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
                      {!server.alias && (
                        <Action.Push
                          title="Edit Server"
                          icon={Icon.Pencil}
                          shortcut={{ modifiers: ["cmd"], key: "e" }}
                          target={
                            <ServerForm
                              server={server}
                              onSaved={() => void refresh()}
                            />
                          }
                        />
                      )}
                      <Action.Push
                        title="Run Saved Command"
                        icon={Icon.List}
                        shortcut={{ modifiers: ["cmd"], key: "l" }}
                        target={<SavedCommandList server={server} />}
                      />
                      <Action.Push
                        title="Run on Multiple Servers"
                        icon={Icon.AppWindowGrid3x3}
                        shortcut={{ modifiers: ["cmd"], key: "m" }}
                        target={<MultiRunForm preselect={[server.id]} />}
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
                        title="Open Ssh Config"
                        icon={Icon.Document}
                        onAction={() => void open(SSH_CONFIG_FILE)}
                      />
                      {!server.alias && (
                        <Action
                          title="Delete Server"
                          icon={Icon.Trash}
                          style={Action.Style.Destructive}
                          onAction={() => void del(server)}
                        />
                      )}
                    </ActionPanel>
                  }
                />
              ))}
            </List.Section>
          ),
      )}
      {!loading && !servers.length && (
        <List.EmptyView
          title="No servers"
          description="Press ⌘N to add a server, or add hosts to ~/.ssh/config."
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
