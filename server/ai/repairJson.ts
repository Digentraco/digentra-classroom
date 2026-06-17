function stripFence(value: string): string {
  return value
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "");
}

export function extractLikelyJson(raw: string): string {
  const stripped = stripFence(raw);
  const first = stripped.indexOf("{");
  const last = stripped.lastIndexOf("}");

  if (first === -1 || last === -1 || last <= first) {
    return stripped;
  }

  return stripped.slice(first, last + 1);
}

export function tryParseJson(raw: string): unknown {
  return JSON.parse(extractLikelyJson(raw));
}

