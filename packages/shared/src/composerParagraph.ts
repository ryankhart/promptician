export function paragraphSeparator(draft: string): string {
  if (!draft.trim() || /\n[ \t\r]*\n[ \t\r]*$/.test(draft)) return "";
  return /\n[ \t\r]*$/.test(draft) ? "\n" : "\n\n";
}

export function citationSpacing(draft: string, start: number, end = start) {
  const rest = draft.slice(end);
  const before = paragraphSeparator(draft.slice(0, start));
  const breaks =
    !rest.trim() || /^[ \t\r]*\n[ \t\r]*\n/.test(rest)
      ? ""
      : /^[ \t\r]*\n/.test(rest)
        ? "\n"
        : "\n\n";
  const after = !breaks && rest.startsWith(" ") ? "" : " " + breaks;
  return { before, after };
}
