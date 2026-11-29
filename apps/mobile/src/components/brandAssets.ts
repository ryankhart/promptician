import Constants from "expo-constants";

import { getBrandMark } from "../lib/branding";

const appVariant = Constants.expoConfig?.extra?.appVariant;

// A build under its own name shows its own tile, whatever the variant.
export const T3_CODE_BRAND_MARK_SOURCE =
  getBrandMark() !== "T3"
    ? require("../../../../assets/promptician/promptician-universal-1024.png")
    : appVariant === "development"
      ? require("../../../../assets/dev/blueprint-ios-1024.png")
      : appVariant === "preview"
        ? require("../../../../assets/nightly/nightly-ios-1024.png")
        : require("../../../../assets/prod/black-ios-1024.png");
