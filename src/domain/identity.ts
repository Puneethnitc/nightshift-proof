import { createHash } from "node:crypto";

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Non-finite number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`).join(",")}}`;
  }
  throw new TypeError("Value is not canonical JSON");
}
export const digest = (value: unknown): string =>
  createHash("sha256")
    .update(typeof value === "string" ? value : canonicalJson(value))
    .digest("hex");
export function workItemId(
  projectKey: string,
  issueKey: string,
  baseSha: string,
): string {
  if (!/^[a-f0-9]{40}$/.test(baseSha))
    throw new TypeError("baseSha must be a full lowercase Git SHA");
  return `issue-${digest(`${projectKey}|${issueKey}|${baseSha}`)}`;
}
export function attemptId(itemId: string, attempt: number): string {
  if (!Number.isInteger(attempt) || attempt < 1)
    throw new RangeError("Attempt must be positive");
  return `${itemId}/attempt-${attempt}`;
}
export function branchName(
  issueKey: string,
  baseSha: string,
  itemId: string,
): string {
  const slug =
    issueKey
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "issue";
  return `nightshift/${slug}-${baseSha.slice(0, 12)}-${digest(itemId).slice(0, 8)}`;
}
export const publicationKey = (itemId: string): string =>
  `publish-${digest(itemId)}`;
