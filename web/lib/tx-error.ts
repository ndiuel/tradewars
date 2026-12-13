/**
 * Mesh wraps a ledger rejection in a generic "ledger refused…" message and puts
 * the node's actual report in `cause`, often as nested JSON strings (Blockfrost
 * wraps the node report more than once). Dig the concrete error out so the UI
 * shows why the transaction failed instead of only that it failed.
 */
export function describeTxError(error: unknown): string {
  const base = error instanceof Error ? error.message : "Transaction failed";
  const cause = (error as { cause?: unknown } | null)?.cause;
  if (typeof cause !== "string") return base;

  const errors = findErrors(cause, 0);
  if (errors.length === 0) return base;
  const detail = [...new Set(errors)].join(" | ").slice(0, 500);
  return `${base} :: ${detail}`;
}

function findErrors(value: unknown, depth: number): string[] {
  if (depth > 8 || value == null) return [];
  if (typeof value === "string") {
    const text = value.trim();
    if (text.startsWith("{") || text.startsWith("[")) {
      try {
        return findErrors(JSON.parse(text), depth + 1);
      } catch {
        return [];
      }
    }
    return [];
  }
  if (Array.isArray(value)) {
    const strings = value.filter(
      (item): item is string =>
        typeof item === "string" &&
        /failure|utxo|missing|invalid|interval|collateral|input/i.test(item),
    );
    if (strings.length > 0) return strings;
    return value.flatMap((item) => findErrors(item, depth + 1));
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.error)) {
      const messages = record.error.filter(
        (item): item is string => typeof item === "string",
      );
      if (messages.length > 0) return messages;
    }
    return Object.values(record).flatMap((item) => findErrors(item, depth + 1));
  }
  return [];
}
