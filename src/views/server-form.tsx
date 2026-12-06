import {
  Action,
  ActionPanel,
  Form,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { randomUUID } from "node:crypto";
import {
  deleteKeyIfOwned,
  importKey,
  saveServer,
  Server,
} from "../lib/servers";

type Values = {
  name: string;
  host: string;
  username: string;
  port: string;
  identityFile: string[];
  publicKeyFile: string[];
};

export function ServerForm({
  server,
  onSaved,
}: {
  server?: Server;
  onSaved?: () => void;
}) {
  const { pop } = useNavigation();

  async function handleSubmit(values: Values) {
    const name = values.name.trim();
    const host = values.host.trim();
    const username = values.username.trim();
    const port = Number(values.port || "22");

    if (!name || !host || !username) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Required fields are missing",
      });
      return;
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Port must be between 1 and 65535",
      });
      return;
    }

    let identityFile = server?.identityFile;
    let publicKeyFile = server?.publicKeyFile;
    const oldFiles: (string | undefined)[] = [];
    try {
      if (values.identityFile?.[0]) {
        oldFiles.push(identityFile);
        identityFile = await importKey(values.identityFile[0], false);
      }
      if (values.publicKeyFile?.[0]) {
        oldFiles.push(publicKeyFile);
        publicKeyFile = await importKey(values.publicKeyFile[0], true);
      }
    } catch {
      await showToast({
        style: Toast.Style.Failure,
        title: "Key file could not be secured",
        message: "Check that the selected key files are readable.",
      });
      return;
    }

    await saveServer({
      id: server?.id ?? randomUUID(),
      name,
      host,
      username,
      port,
      ...(identityFile ? { identityFile } : {}),
      ...(publicKeyFile ? { publicKeyFile } : {}),
    });
    for (const old of oldFiles) await deleteKeyIfOwned(old);
    await showToast({
      style: Toast.Style.Success,
      title: server ? "SSH server updated" : "SSH server saved",
    });
    onSaved?.();
    pop();
  }

  return (
    <Form
      navigationTitle={server ? "Edit SSH Server" : "Add SSH Server"}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save Server"
            icon="server-add.png"
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Servers are saved to ~/.ssh/raycast-manager/servers.json (JSON, owner-only). Selected keys are copied to ~/.ssh/raycast-manager/keys with safe permissions." />
      <Form.TextField
        id="name"
        title="Server Name"
        placeholder="Production"
        defaultValue={server?.name}
      />
      <Form.TextField
        id="host"
        title="Host"
        placeholder="server.example.com or 192.0.2.10"
        defaultValue={server?.host}
      />
      <Form.TextField
        id="username"
        title="Username"
        placeholder="ubuntu"
        defaultValue={server?.username}
      />
      <Form.TextField
        id="port"
        title="Port"
        defaultValue={String(server?.port ?? 22)}
      />
      <Form.FilePicker
        id="identityFile"
        title="Private Key"
        allowMultipleSelection={false}
        canChooseDirectories={false}
      />
      <Form.FilePicker
        id="publicKeyFile"
        title="Public Key (Optional)"
        allowMultipleSelection={false}
        canChooseDirectories={false}
      />
      <Form.Description
        text={
          server?.identityFile
            ? "A key is already saved. Pick a file only to replace it. Passwords are never stored."
            : "For passphrase protected keys, OpenSSH will ask in Terminal. Passwords are never stored."
        }
      />
    </Form>
  );
}
