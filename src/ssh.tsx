import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  List,
  showToast,
  Toast,
  useNavigation,
  Detail,
  Clipboard,
  open,
} from "@raycast/api";
import { spawn } from "node:child_process";
import { useEffect, useState } from "react";
import { DATA_DIR, getServers, removeServer, Server } from "./servers";
import { ServerForm } from "./server-form";

function sshArgs(server: Server, remoteCommand?: string) {
  const args = ["-p", String(server.port), "-o", "ConnectTimeout=10"];
  if (server.identityFile)
    args.push("-i", server.identityFile, "-o", "IdentitiesOnly=yes");
  args.push(`${server.username}@${server.host}`);
  if (remoteCommand) args.push(remoteCommand);
  return args;
}
function openTerminal(server: Server) {
  const args = sshArgs(server)
    .map((v) => `'${v.replaceAll("'", "'\\''")}'`)
    .join(" ");
  const script = `tell application "Terminal" to do script "ssh ${args.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
  const child = spawn("/usr/bin/osascript", ["-e", script], {
    detached: true,
    stdio: "ignore",
  });
  child.on(
    "error",
    (e) =>
      void showToast({
        style: Toast.Style.Failure,
        title: "Terminal açılamadı",
        message: e.message,
      }),
  );
  child.unref();
}
function RunCommand({ server }: { server: Server }) {
  const { push } = useNavigation();
  async function submit({ command }: { command: string }) {
    const text = command.trim();
    if (!text) return;
    const ok = await confirmAlert({
      title: "Uzak komutu çalıştır?",
      message: `${server.name} üzerinde çalışacak komut:\n\n${text}`,
      primaryAction: {
        title: "Çalıştır",
        style: Alert.ActionStyle.Destructive,
      },
    });
    if (!ok) return;
    const args = sshArgs(server, text);
    const child = spawn("/usr/bin/ssh", args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "",
      error = "";
    child.stdout.setEncoding("utf8").on("data", (d: string) => {
      output += d;
    });
    child.stderr.setEncoding("utf8").on("data", (d: string) => {
      error += d;
    });
    child.on("error", (e) =>
      push(<Detail markdown={`SSH başlatılamadı\n\n${e.message}`} />),
    );
    child.on("close", (code) =>
      push(
        <Detail
          markdown={`## ${server.name} · çıkış kodu ${code ?? "bilinmiyor"}\n\n\`\`\`text\n${(output || "(çıktı yok)").slice(0, 12000)}\n\`\`\`${error ? `\n\n### Hata çıktısı\n\n\`\`\`text\n${error.slice(0, 6000)}\n\`\`\`` : ""}`}
        />,
      ),
    );
  }
  return (
    <Form
      navigationTitle={`Komut · ${server.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Komutu Gönder"
            icon={Icon.Terminal}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        text={`SSH hedefi: ${server.username}@${server.host}:${server.port}. Çalıştırmadan önce onay ekranı gösterilir.`}
      />
      <Form.TextArea id="command" title="Komut" placeholder="uname -a" />
    </Form>
  );
}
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
        title: `${server.name} silinsin mi?`,
        primaryAction: { title: "Sil", style: Alert.ActionStyle.Destructive },
      }))
    )
      return;
    await removeServer(server.id);
    await refresh();
  }
  return (
    <List isLoading={loading} searchBarPlaceholder="Sunucu ara…">
      {servers.map((server) => (
        <List.Item
          key={server.id}
          title={server.name}
          subtitle={`${server.username}@${server.host}:${server.port}`}
          icon="ssh-server.png"
          actions={
            <ActionPanel>
              <Action
                title="Terminalde Bağlan"
                icon={Icon.Terminal}
                onAction={() => openTerminal(server)}
              />
              <Action.Push
                title="Sunucuyu Düzenle"
                icon={Icon.Pencil}
                shortcut={{ modifiers: ["cmd"], key: "e" }}
                target={
                  <ServerForm server={server} onSaved={() => void refresh()} />
                }
              />
              <Action.Push
                title="Komut Gönder"
                icon={Icon.Terminal}
                target={<RunCommand server={server} />}
              />
              <Action
                title="Ssh Komutunu Kopyala"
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
                title="Sunucu Ekle"
                icon={Icon.Plus}
                shortcut={{ modifiers: ["cmd"], key: "n" }}
                target={<ServerForm onSaved={() => void refresh()} />}
              />
              <Action
                title="Veri Klasörünü Aç"
                icon={Icon.Folder}
                onAction={() => void open(DATA_DIR)}
              />
              <Action
                title="Sunucuyu Sil"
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
          title="Kayıtlı sunucu yok"
          description="Sunucu eklemek için ⌘N'e bas."
          icon={Icon.Terminal}
          actions={
            <ActionPanel>
              <Action.Push
                title="Sunucu Ekle"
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
