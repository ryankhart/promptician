import type { ModelCapabilities } from "@t3tools/contracts/model";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";

import {
  applyProviderOptionSelection,
  resolveProviderOptionDescriptors,
} from "../../lib/providerOptions";

/** Spoken questions skip most of the thinking, so the answer starts sooner. */
export const TALK_MODE_EFFORT = "low";

export function effortOf(selection: ModelSelection): string | undefined {
  const value = selection.options?.find((option) => option.id === "effort")?.value;
  return typeof value === "string" ? value : undefined;
}

/** `selection` at talk mode's effort; unchanged when it's there already or its model lacks it. */
export function withTalkModeEffort(
  selection: ModelSelection,
  capabilities: ModelCapabilities | null | undefined,
): ModelSelection {
  if (effortOf(selection) === TALK_MODE_EFFORT) return selection;
  const options = applyProviderOptionSelection(
    resolveProviderOptionDescriptors({ capabilities, selections: selection.options }),
    { id: "effort", value: TALK_MODE_EFFORT },
  );
  return options === null ? selection : { ...selection, options };
}

/** `selection` with its effort set back to `effort`, or to the model's default when undefined. */
export function withEffort(selection: ModelSelection, effort: string | undefined): ModelSelection {
  const others = (selection.options ?? []).filter((option) => option.id !== "effort");
  return {
    ...selection,
    options: effort === undefined ? others : [...others, { id: "effort", value: effort }],
  };
}
