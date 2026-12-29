/** Every leaf, so a `null` buried anywhere is caught. */
export function leaves(value: unknown): unknown[] {
  if (value !== null && typeof value === "object") return Object.values(value).flatMap(leaves);

  return [value];
}
