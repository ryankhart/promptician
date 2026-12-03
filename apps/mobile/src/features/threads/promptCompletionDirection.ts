// Custom build: ghost-text completion of the draft in the composer.
const isRightToLeft = (codePoint: number) =>
  (codePoint >= 0x0590 && codePoint <= 0x08ff) ||
  (codePoint >= 0xfb1d && codePoint <= 0xfdff) ||
  (codePoint >= 0xfe70 && codePoint <= 0xfefc);

/**
 * Whether Android lays out the draft's last paragraph right to left (its first letter is Hebrew
 * or Arabic). The native editor draws no grey text there, so asking would be wasted.
 */
export function endsInRightToLeftParagraph(draft: string): boolean {
  for (const char of draft.slice(draft.lastIndexOf("\n") + 1)) {
    if (/\p{L}/u.test(char)) return isRightToLeft(char.codePointAt(0) ?? 0);
  }
  return false;
}
