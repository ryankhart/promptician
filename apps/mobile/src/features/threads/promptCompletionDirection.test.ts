import { describe, expect, it } from "vite-plus/test";

import { endsInRightToLeftParagraph } from "./promptCompletionDirection";

describe("endsInRightToLeftParagraph", () => {
  it("follows the first letter of the last paragraph", () => {
    expect(endsInRightToLeftParagraph("Please add a test for the")).toBe(false);
    expect(endsInRightToLeftParagraph("שלום, תוסיף בדיקה")).toBe(true);
    expect(endsInRightToLeftParagraph("12 - أضف اختبارا")).toBe(true);
    expect(endsInRightToLeftParagraph("שלום\nPlease add")).toBe(false);
    expect(endsInRightToLeftParagraph("Fix this\nתוסיף")).toBe(true);
    expect(endsInRightToLeftParagraph("123 ...")).toBe(false);
  });
});
