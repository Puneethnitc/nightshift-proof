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

export function parseContext(value: unknown): WorkflowContext {
  if (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    !("run" in value)
  ) {
    if ("content" in value) return WorkflowContextSchema.parse(value.content);
    if ("output" in value) return WorkflowContextSchema.parse(value.output);
  }
  return WorkflowContextSchema.parse(value);
}

export function contextJson(value: WorkflowContext): JsonObject {
  return parseContext(JSON.parse(JSON.stringify(value))) as JsonObject;
}

export function itemContext(
  context: WorkflowContext,
  item: WorkItem,
  status?: WorkItem["status"],
  reason?: string,
): WorkflowContext {
  const reasons =
    reason !== undefined && item.reasons.at(-1) !== reason
      ? [...item.reasons, reason]
      : item.reasons;
  const nextStatus = status ?? item.status;
  const changed = nextStatus !== item.status || reasons !== item.reasons;
  return parseContext({
    ...context,
    item: { ...item, status: nextStatus, reasons },
    revision: context.revision + (changed ? 1 : 0),
  });
}

export function requiredItem(context: WorkflowContext): WorkItem {
  if (!context.item) throw new Error("Scout must produce a work item first");
  return context.item;
}

export function isJsonValue(value: unknown): value is JsonValue {
  return value !== undefined;
}
