import { Action, ActionPanel, List, showToast, Toast } from "@raycast/api";

const items = [
  { id: "1", title: "Merhaba Dünya", subtitle: "İlk komutun" },
  { id: "2", title: "Raycast API", subtitle: "developers.raycast.com" },
  {
    id: "3",
    title: "Düzenle ve kaydet",
    subtitle: "src/index.tsx dosyasını değiştir",
  },
];

export default function Command() {
  return (
    <List searchBarPlaceholder="Ara...">
      {items.map((item) => (
        <List.Item
          key={item.id}
          title={item.title}
          subtitle={item.subtitle}
          actions={
            <ActionPanel>
              <Action
                title="Bildirim Göster"
                onAction={() =>
                  showToast({ style: Toast.Style.Success, title: item.title })
                }
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
