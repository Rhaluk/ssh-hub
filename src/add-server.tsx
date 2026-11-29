import { Action, ActionPanel, Form, Icon, showToast, Toast, useNavigation } from "@raycast/api";
import { randomUUID } from "node:crypto";
import { access, chmod, copyFile, lstat, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join, basename } from "node:path";
import { saveServer } from "./servers";

type Values = { name: string; host: string; username: string; port: string; identityFile: string[]; publicKeyFile: string[] };

export default function AddServer() {
  const { pop } = useNavigation();

  async function handleSubmit(values: Values) {
    const name = values.name.trim();
    const host = values.host.trim();
    const username = values.username.trim();
    const port = Number(values.port || "22");
    const pickedKey = values.identityFile?.[0];
    const pickedPublicKey = values.publicKeyFile?.[0];

    if (!name || !host || !username) {
      await showToast({ style: Toast.Style.Failure, title: "Required fields are missing" });
      return;
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      await showToast({ style: Toast.Style.Failure, title: "Port must be between 1 and 65535" });
      return;
    }
    let identityFile: string | undefined;
    if (pickedKey) {
      try {
        await access(pickedKey);
        if (!(await lstat(pickedKey)).isFile()) throw new Error("Not a file");
        const keyDirectory = join(homedir(), ".ssh", "raycast-manager");
        await mkdir(keyDirectory, { recursive: true, mode: 0o700 });
        await chmod(keyDirectory, 0o700);
        identityFile = join(keyDirectory, `${randomUUID()}-${basename(pickedKey)}`);
        await copyFile(pickedKey, identityFile);
        await chmod(identityFile, 0o600);
        if (pickedPublicKey?.[0]) {
          if (!(await lstat(pickedPublicKey[0])).isFile()) throw new Error("Public key is not a file");
          const publicPath = join(keyDirectory, `${randomUUID()}-${basename(pickedPublicKey[0])}`);
          await copyFile(pickedPublicKey[0], publicPath);
          await chmod(publicPath, 0o644);
        }
      } catch {
        await showToast({ style: Toast.Style.Failure, title: "Key file could not be secured", message: "Check that the selected key files are readable." });
        return;
      }
    }

    await saveServer({ id: randomUUID(), name, host, username, port, ...(identityFile ? { identityFile } : {}) });
    await showToast({ style: Toast.Style.Success, title: "SSH server saved" });
    pop();
  }

  return (
    <Form
      navigationTitle="Add SSH Server"
      actions={<ActionPanel><Action.SubmitForm title="Save Server" icon={Icon.SaveDocument} onSubmit={handleSubmit} /></ActionPanel>}
    >
      <Form.Description text="Connection details are stored in Raycast's encrypted local storage. A selected private key is copied to ~/.ssh/raycast-manager with owner-only permissions." />
      <Form.TextField id="name" title="Server Name" placeholder="Production" />
      <Form.TextField id="host" title="Host" placeholder="server.example.com or 192.0.2.10" />
      <Form.TextField id="username" title="Username" placeholder="ubuntu" />
      <Form.TextField id="port" title="Port" defaultValue="22" />
      <Form.FilePicker id="identityFile" title="Private Key" allowMultipleSelection={false} canChooseDirectories={false} />
      <Form.FilePicker id="publicKeyFile" title="Public Key (Optional)" allowMultipleSelection={false} canChooseDirectories={false} />
      <Form.Description text="For passphrase protected keys, OpenSSH will ask in Terminal. Passwords are never stored." />
    </Form>
  );
}
