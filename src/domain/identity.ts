import { createHash } from "node:crypto";

function serializeScalar(value: null | string | boolean): string {
  return JSON.stringify(value);
}

function serializeFiniteNumber(value: number): string {
  if (!Number.isFinite(value)) {
    throw new TypeError("Non-finite number");
  }
  return JSON.stringify(value);
}

function serializeArray(items: unknown[]): string {
  return "[" + items.map(serializeUnknown).join(",") + "]";
}

function serializeRecord(value: Record<string, unknown>): string {
  const entries = Object.entries(value)
    .filter(([, entry]) => entry !== undefined)
    .sort(([left], [right]) => left.localeCompare(right));
  return (
    "{" +
    entries
      .map(
        ([key, entry]) => JSON.stringify(key) + ":" + serializeUnknown(entry),
      )
      .join(",") +
    "}"
  );
}

function serializeUnknown(value: unknown): string {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return serializeScalar(value);
  }
  if (typeof value === "number") {
    return serializeFiniteNumber(value);
  }
  if (Array.isArray(value)) {
    return serializeArray(value);
  }
  if (typeof value === "object") {
    return serializeRecord(value as Record<string, unknown>);
  }
  throw new TypeError("Value is not canonical JSON");
}

export function canonicalJson(value: unknown): string {
  return serializeUnknown(value);
}

function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function digest(value: unknown): string {
  const payload = typeof value === "string" ? value : canonicalJson(value);
  return sha256Hex(payload);
}

export function workItemId(
  projectKey: string,
  issueKey: string,
  baseSha: string,
): string {
  if (!/^[a-f0-9]{40}$/.test(baseSha)) {
    throw new TypeError("baseSha must be a full lowercase Git SHA");
  }
  return "issue-" + digest(projectKey + "|" + issueKey + "|" + baseSha);
}

export function attemptId(itemId: string, attempt: number): string {
  if (!Number.isInteger(attempt) || attempt < 1) {
    throw new RangeError("Attempt must be positive");
  }
  return itemId + "/attempt-" + attempt;
}

function slugifyIssueKey(issueKey: string): string {
  return (
    issueKey
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "issue"
  );
}

export function branchName(
  issueKey: string,
  baseSha: string,
  itemId: string,
): string {
  const slug = slugifyIssueKey(issueKey);
  return (
    "nightshift/" +
    slug +
    "-" +
    baseSha.slice(0, 12) +
    "-" +
    digest(itemId).slice(0, 8)
  );
}

export function publicationKey(itemId: string): string {
  return "publish-" + digest(itemId);
}
