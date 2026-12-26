import {
  getDescriptorStringValue,
  getPromptControlledTraits,
  getTraitSelectChange,
  isReasoningSelect,
  selectableProviderOptionChoices,
} from "@t3tools/client-runtime/model-traits";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import type { ServerConfig } from "@t3tools/contracts/server";
import { useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { mobilePreferencesAtom } from "../../state/preferences";
import { resolveModelFavoriteSlug } from "@t3tools/shared/serverSettings";
import { useMemo } from "react";
import { useGT } from "gt-react-native";
import { Pressable, View } from "react-native";
import { AppText } from "../../components/ui/AppText";
import { IconButton } from "../../components/ui/IconButton";
import { Menu } from "../../components/ui/Menu";
import type { ModelOption } from "../../lib/modelOptions";
import { resolveProviderOptionDescriptors } from "../../lib/providerOptions";
import { withRememberedModelOptions } from "../../state/use-model-option-memory";

function modelName(slug: string, fallback: string) {
  const codename =
    /^gpt-([0-9.]+)-([a-z]+)$/i.exec(slug) ?? /^gemini-([0-9.]+)-([a-z]+)$/i.exec(slug);
  if (codename?.[2]) {
    const name = codename[2];
    return name.charAt(0).toUpperCase() + name.slice(1) + " " + codename[1];
  }
  return fallback.replace(/^Claude /i, "").replace(/^Z[ -]?AI\s*\/\s*/i, "");
}

export function AndroidModelStepper(props: {
  readonly config: ServerConfig | null;
  readonly models: ReadonlyArray<ModelOption>;
  readonly current: ModelOption | null;
  readonly selection: ModelSelection;
  readonly reported: ModelSelection | null | undefined;
  readonly prompt: string;
  readonly disabled: boolean;
  readonly onSettings: () => void;
  readonly onSelect: (option: ModelOption, selection: ModelSelection) => void;
}) {
  const gt = useGT();
  const { current, selection, config } = props;
  const descriptors = resolveProviderOptionDescriptors({
    capabilities: current?.capabilities,
    selections: selection.options,
  });
  const reasoning = descriptors.filter(isReasoningSelect);
  const effort = reasoning.find((item) => item.role === "reasoning") ?? reasoning[0];
  const traits = getPromptControlledTraits(descriptors, props.prompt);
  const controlled = traits.ultrathinkPromptControlled && effort === traits.primarySelectDescriptor;
  const options = effort ? selectableProviderOptionChoices(effort) : [];
  const value = getDescriptorStringValue(effort ?? null, selection, props.reported);
  const index = options.findIndex((option) => option.id === value);
  const label = modelName(current?.slug ?? selection.model, current?.label ?? selection.model);
  const level = controlled ? "Ultrathink" : (options[index]?.label ?? effort?.label);
  const preferences = useAtomValue(mobilePreferencesAtom);
  const saved =
    config?.settings.favorites ??
    (AsyncResult.isSuccess(preferences) ? preferences.value.modelFavorites : undefined);
  const favorites = useMemo(
    () =>
      (saved ?? []).flatMap((favorite) => {
        const slug = resolveModelFavoriteSlug(config?.providers ?? [], favorite);
        const model = props.models.find(
          (item) => item.selection.instanceId === favorite.provider && item.slug === slug,
        );
        return model &&
          !model.isUnavailable &&
          !model.isHidden &&
          !model.providerSubProviders?.some(
            (sub) => sub.name === model.subtitle && sub.unavailableReason !== undefined,
          )
          ? [model]
          : [];
      }),
    [config, props.models, saved],
  );
  const step = (direction: number) => {
    const next = options[index + direction];
    if (!effort || !current || !next || props.disabled || controlled || index < 0) return;
    const change = getTraitSelectChange({ ...traits, descriptors }, effort, props.prompt, next.id);
    if (change) props.onSelect(current, { ...selection, options: change.modelOptions ?? [] });
  };
  const settings = gt`Model and reasoning settings`;
  const button = (
    <Pressable
      className="h-[44px] w-[102px] items-center justify-center"
      accessibilityRole="button"
      accessibilityLabel={[settings, label, level].filter(Boolean).join(", ")}
      onPress={props.onSettings}
    >
      <AppText
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
        className="text-sm font-t3-semibold text-foreground"
      >
        {label}
      </AppText>
      {level ? (
        <AppText
          accessibilityLiveRegion="polite"
          numberOfLines={1}
          adjustsFontSizeToFit
          className="text-xs font-t3-medium text-primary"
        >
          {level}
        </AppText>
      ) : null}
    </Pressable>
  );
  const canStep = !props.disabled && !controlled && index >= 0;
  return (
    <View className="flex-row items-center rounded-2xl bg-primary/15">
      {effort && options.length > 1 ? (
        <IconButton
          icon="minus"
          accessibilityLabel={gt`Decrease ${{ label: effort.label }}`}
          disabled={!canStep || index === 0}
          onPress={() => step(-1)}
        />
      ) : null}
      {props.disabled || favorites.length === 0 ? (
        button
      ) : (
        <Menu
          accessible
          accessibilityRole="button"
          accessibilityLabel={[settings, label, level].filter(Boolean).join(", ")}
          actions={[
            ...favorites.map((model) => ({
              id: model.key,
              title: `${modelName(model.slug, model.label)} · ${model.providerLabel}`,
              state: model.key === current?.key ? ("on" as const) : ("off" as const),
            })),
            { id: "settings", title: settings },
          ]}
          onPressAction={({ nativeEvent }) => {
            const model = favorites.find((item) => item.key === nativeEvent.event);
            if (!model) props.onSettings();
            else if (model.key !== current?.key)
              props.onSelect(model, withRememberedModelOptions(model.selection));
          }}
        >
          <View pointerEvents="none">{button}</View>
        </Menu>
      )}
      {effort && options.length > 1 ? (
        <IconButton
          icon="plus"
          accessibilityLabel={gt`Increase ${{ label: effort.label }}`}
          disabled={!canStep || index === options.length - 1}
          onPress={() => step(1)}
        />
      ) : null}
    </View>
  );
}
