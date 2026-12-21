import type { JsonObject, JsonValue } from "@future-agi/omega-core";
import { z } from "zod";
import { RunSchema, WorkItemSchema, type WorkItem } from "../domain/schemas.js";

export const WORKFLOW_VERSION = "1";

export const WORKFLOW_NODES = [
  "Scout",
  "Policy",
  "Planner",
  "Repair",
  "Verify",
  "Publish",
  "Report",
] as const;

export const WorkflowContextSchema = z.object({
  run: RunSchema,
  item: WorkItemSchema.optional(),
  revision: z.int().nonnegative(),
  report: z.string().optional(),
});

export type WorkflowContext = z.infer<typeof WorkflowContextSchema>;

type ContextEnvelope = { content?: unknown; output?: unknown };

function isContextEnvelope(value: unknown): value is ContextEnvelope {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !("run" in value)
  );
}

function unwrapContextEnvelope(envelope: ContextEnvelope): unknown {
  if ("content" in envelope) {
    return envelope.content;
  }
  if ("output" in envelope) {
    return envelope.output;
  }
  return envelope;
}

export function parseContext(value: unknown): WorkflowContext {
  const payload = isContextEnvelope(value)
    ? unwrapContextEnvelope(value)
    : value;
  return WorkflowContextSchema.parse(payload);
}

export function contextJson(value: WorkflowContext): JsonObject {
  return parseContext(JSON.parse(JSON.stringify(value))) as JsonObject;
}

function extendReasons(
  reasons: ReadonlyArray<string>,
  nextReason: string | undefined,
): ReadonlyArray<string> {
  if (nextReason === undefined || reasons.at(-1) === nextReason) {
    return reasons;
  }
  return [...reasons, nextReason];
}

function bumpRevision(context: WorkflowContext, changed: boolean): number {
  return context.revision + (changed ? 1 : 0);
}

export function itemContext(
  context: WorkflowContext,
  item: WorkItem,
  status?: WorkItem["status"],
  reason?: string,
): WorkflowContext {
  const reasons = extendReasons(item.reasons, reason);
  const nextStatus = status ?? item.status;
  const changed = nextStatus !== item.status || reasons !== item.reasons;
  return parseContext({
    ...context,
    item: { ...item, status: nextStatus, reasons },
    revision: bumpRevision(context, changed),
  });
}

export function requiredItem(context: WorkflowContext): WorkItem {
  if (!context.item) {
    throw new Error("Scout must produce a work item first");
  }
  return context.item;
}

export function isJsonValue(value: unknown): value is JsonValue {
  return value !== undefined;
}
