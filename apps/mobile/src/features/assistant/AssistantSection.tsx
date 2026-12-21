import { useAtomValue } from "@effect/atom-react";
import Constants from "expo-constants";
import { useGT } from "gt-react-native";

import { ListActionRow } from "../../components/ui/ListActionRow";
import * as Dialog from "../../components/ui/Dialog";
import { makePermissionStatusAtom } from "../../lib/permissionStatusAtom";
import { getProductName } from "../../lib/branding";
import { SettingsSection } from "../settings/components/SettingsSection";
import { assistantModule } from "./assistantModule";

// Chosen in Android's settings, so it is read again each time the app comes back.
const defaultAssistantAtom = makePermissionStatusAtom<boolean | null>({
  label: "mobile:assistant:is-default",
  initial: null,
  read: async () => assistantModule?.isDefaultAssistant() ?? false,
});

/** Android only: shows whether this app is the phone's digital assistant, and where to change it. */
export function AssistantSection() {
  if (!assistantModule) return null;
  return <AndroidAssistantSection assistant={assistantModule} />;
}

function AndroidAssistantSection(props: {
  readonly assistant: NonNullable<typeof assistantModule>;
}) {
  const gt = useGT();
  const isDefault = useAtomValue(defaultAssistantAtom);
  // The installed app's own name ("Promptician"), because that is what Android's list shows.
  const appName = Constants.expoConfig?.name ?? getProductName();
  return (
    <SettingsSection
      title={gt`Digital assistant`}
      footer={gt`As your phone's digital assistant, ${{ appName }} opens GPT-Live in Focus in a new thread without a project when you use the assistant gesture, such as holding the side button.`}
    >
      <ListActionRow
        icon="mic"
        label={
          isDefault ? gt`${{ appName }} is your digital assistant` : gt`Set as digital assistant`
        }
        description={
          isDefault
            ? gt`Change it in Android settings`
            : gt`Choose ${{ appName }} under Digital assistant app in Android settings`
        }
        onPress={() => {
          if (props.assistant.openAssistantSettings()) return;
          Dialog.alert(
            gt`Could not open Android settings`,
            gt`Open Settings > Apps > Default apps > Digital assistant app.`,
          );
        }}
      />
    </SettingsSection>
  );
}
