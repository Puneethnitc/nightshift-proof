import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { LedgerEventSchema, type LedgerEvent } from "../domain/schemas.js";
import { canonicalJson, digest } from "../domain/identity.js";

const GENESIS = "0".repeat(64);
type NewEvent = Pick<
  LedgerEvent,
  "timestamp" | "runId" | "type" | "message" | "payload"
> &
  Partial<Pick<LedgerEvent, "workItemId">> & { idempotencyKey?: string };
const withoutHash = (event: LedgerEvent): unknown =>
  Object.fromEntries(
    Object.entries(event).filter(([key]) => key !== "eventHash"),
  );
const eventHash = (event: LedgerEvent): string =>
  digest(canonicalJson(withoutHash(event)) + event.previousEventHash);
export function verifyLedger(events: readonly LedgerEvent[]): void {
  let previous = GENESIS;
  events.forEach((event, index) => {
    LedgerEventSchema.parse(event);
    if (event.sequence !== index + 1 || event.previousEventHash !== previous)
      throw new Error("Ledger continuity failure");
    if (
      event.payloadSha256 !== digest(event.payload) ||
      event.eventHash !== eventHash(event)
    )
      throw new Error("Ledger hash failure");
    previous = event.eventHash;
  });
}
/** Process-wide per-ledger append/read serialization. */
const ledgerQueues = new Map<string, Promise<void>>();

function enqueue<T>(path: string, operation: () => Promise<T>): Promise<T> {
  const key = resolve(path);
  const previous = ledgerQueues.get(key) ?? Promise.resolve();
  let result: T | undefined;
  let failure: unknown;
  const next = previous.then(async () => {
    try {
      result = await operation();
    } catch (error) {
      failure = error;
    }
  });
  ledgerQueues.set(key, next);
  return next.then(async () => {
    if (ledgerQueues.get(key) === next) ledgerQueues.delete(key);
    if (failure) throw failure;
    return result as T;
  });
}

export class HashLinkedLedger {
  constructor(private readonly path: string) {}

  /**
   * Serialize appends and reads per ledger path across all instances in this
   * process so concurrent heartbeats and workflow steps cannot fork the chain.
   */
  async append(input: NewEvent): Promise<LedgerEvent> {
    return enqueue(this.path, () => this.appendUnlocked(input));
  }

  async read(): Promise<LedgerEvent[]> {
    return enqueue(this.path, () => this.readUnlocked());
  }

  private async readUnlocked(): Promise<LedgerEvent[]> {
    const text = await readFile(this.path, "utf8").catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return "";
        throw error;
      },
    );
    const events = text
      .split("\n")
      .filter(Boolean)
      .map((line) => LedgerEventSchema.parse(JSON.parse(line)));
    verifyLedger(events);
    return events;
  }

  private async appendUnlocked(input: NewEvent): Promise<LedgerEvent> {
    const events = await this.readUnlocked();
    if (input.idempotencyKey) {
      const existing = events.find(
        (event) => event.payload.idempotencyKey === input.idempotencyKey,
      );
      if (existing) return existing;
    }
    const previous = events.at(-1);
    const { idempotencyKey, ...eventInput } = input;
    const payload = {
      ...eventInput.payload,
      ...(idempotencyKey ? { idempotencyKey } : {}),
    };
    const base = {
      schema: "nightshift-proof/ledger-event-v1" as const,
      sequence: events.length + 1,
      ...eventInput,
      payload,
      payloadSha256: digest(payload),
      previousEventHash: previous?.eventHash ?? GENESIS,
    };
    const event = LedgerEventSchema.parse({
      ...base,
      eventHash: digest(canonicalJson(base) + base.previousEventHash),
    });
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    await appendFile(this.path, `${JSON.stringify(event)}\n`, { mode: 0o600 });
    return event;
  }
}
