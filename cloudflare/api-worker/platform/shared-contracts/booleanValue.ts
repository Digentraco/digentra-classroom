/**
 * Preserves only an explicit boolean. Callers own the fail-closed default for
 * their particular policy field; truthy/falsy coercion is deliberately denied.
 */
export function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}
