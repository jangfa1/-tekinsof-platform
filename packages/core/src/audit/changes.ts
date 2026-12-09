// Field-by-field difference for `*.updated` audit rows: only what actually changed.
export function changedFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): Record<string, { from: unknown; to: unknown }> {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  for (const [key, to] of Object.entries(after)) {
    const from = before[key] ?? null;
    if ((to ?? null) !== from) changes[key] = { from, to: to ?? null };
  }
  return changes;
}
