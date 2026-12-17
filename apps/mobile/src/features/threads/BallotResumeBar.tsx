// Custom build: compact Resume shortcut above the message box for unfinished ballots in this thread.
import { useNavigation } from "@react-navigation/native";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { htmlRenderFileName } from "@t3tools/shared/htmlRender";
import { useGT } from "gt-react-native";
import { Keyboard, View } from "react-native";

import { Chip } from "../../components/ui/Chip";
import { Menu } from "../../components/ui/Menu";
import type { AttachmentFileRouteParams } from "../files/AttachmentFileScreen";
import { useUnfinishedBallots, type UnfinishedBallot } from "./ballotDrafts";

export function ballotResumeRouteParams(
  environmentId: EnvironmentId,
  threadId: ThreadId,
  ballot: Pick<UnfinishedBallot, "attachmentId" | "title">,
): AttachmentFileRouteParams {
  return {
    environmentId: String(environmentId),
    threadId: String(threadId),
    attachmentId: ballot.attachmentId,
    name: htmlRenderFileName(ballot.title),
    mimeType: "text/html",
    sizeBytes: "0",
    htmlRender: "1",
    resume: "1",
  };
}

function ballotDisplayTitle(title: string): string {
  const trimmed = title.trim();
  return trimmed.length > 0 && trimmed !== "HTML" ? trimmed : "";
}

export function BallotResumeBar(props: {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly enabled?: boolean;
}) {
  const gt = useGT();
  const navigation = useNavigation();
  const ballots = useUnfinishedBallots(
    props.environmentId,
    props.threadId,
    props.enabled !== false,
  );
  if (ballots.length === 0) return null;

  const openBallot = (ballot: UnfinishedBallot) => {
    Keyboard.dismiss();
    navigation.navigate(
      "ThreadAttachment",
      ballotResumeRouteParams(props.environmentId, props.threadId, ballot),
    );
  };

  if (ballots.length === 1) {
    const ballot = ballots[0]!;
    const title = ballotDisplayTitle(ballot.title);
    const label = title ? gt`Resume · ${{ title }}` : gt`Resume`;
    const accessibilityLabel = title ? gt`Resume ${{ title }}` : gt`Resume ballot`;
    return (
      <View className="flex-row items-center pb-2">
        <Chip
          icon="list.number"
          label={label}
          accessibilityLabel={accessibilityLabel}
          onPress={() => openBallot(ballot)}
        />
      </View>
    );
  }

  return (
    <View className="flex-row items-center pb-2">
      <Menu
        accessible
        accessibilityRole="button"
        accessibilityLabel={gt`Resume unfinished ballots`}
        title={gt`Unfinished ballots`}
        actions={ballots.map((entry) => ({
          id: entry.attachmentId,
          title: ballotDisplayTitle(entry.title) || gt`Ballot`,
        }))}
        onPressAction={({ nativeEvent }) => {
          const selected = ballots.find((entry) => entry.attachmentId === nativeEvent.event);
          if (selected) openBallot(selected);
        }}
      >
        <Chip
          icon="list.number"
          trailingIcon="chevron.down"
          label={gt`Resume (${{ count: ballots.length }})`}
        />
      </Menu>
    </View>
  );
}
