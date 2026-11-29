// Text an earlier build saved under the name "T3 Code" and that clients show as stored: the
// label a device sent when it paired, and the notice a restart left in a thread. A build under
// another name shows these exact texts under its own name; what is stored stays as it is.
// The name swap leaves this pattern alone (scripts/lib/product-name-kept.json).
const STORED_UNDER_THE_OLD_NAME =
  /^T3 Code (Desktop|Web|Mobile|restarted and stopped background work|restarted and resumed this turn)$/;

export function underCurrentName(storedText: string, appName: string): string {
  return storedText.replace(STORED_UNDER_THE_OLD_NAME, `${appName} $1`);
}
