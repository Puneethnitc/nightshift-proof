import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { LedgerEventSchema, type LedgerEvent } from "../domain/schemas.js";
import { canonicalJson, digest } from "../domain/identity.js";

const GENESIS_HASH = "0".repeat(64);

type AppendRequest = Pick<
  LedgerEvent,
  "timestamp" | "runId" | "type" | "message" | "payload"
> &
  Partial<Pick<LedgerEvent, "workItemId">> & { idempotencyKey?: string };

function eventWithoutHash(event: LedgerEvent): unknown {
  const fields: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(event)) {
    if (name !== "eventHash") fields[name] = value;
  }
  return fields;
}

function computeEventHash(event: LedgerEvent): string {
  return digest(
    canonicalJson(eventWithoutHash(event)) + event.previousEventHash,
  );
}

function validateLedgerChain(events: readonly LedgerEvent[]): void {
  let expectedHash = GENESIS_HASH;
  for (const [index, event] of events.entries()) {
    LedgerEventSchema.parse(event);
    if (
      event.sequence !== index + 1 ||
      event.previousEventHash !== expectedHash
    ) {
      throw new Error("Ledger continuity failure");
    }
    if (
      event.payloadSha256 !== digest(event.payload) ||
      event.eventHash !== computeEventHash(event)
    ) {
      throw new Error("Ledger hash failure");
    }
    expectedHash = event.eventHash;
  }
}

const pendingLedgerActions = new Map<string, Promise<void>>();

function serializeLedgerAccess<T>(
  path: string,
  action: () => Promise<T>,
): Promise<T> {
  const key = resolve(path);
  const previous = pendingLedgerActions.get(key) ?? Promise.resolve();
  let value: T | undefined;
  let error: unknown;
  const next = previous.then(async () => {
    try {
      value = await action();
    } catch (caught) {
      error = caught;
    }
  });
  pendingLedgerActions.set(key, next);
  return next.then(async () => {
    if (pendingLedgerActions.get(key) === next) {
      pendingLedgerActions.delete(key);
    }
    if (error) throw error;
    return value as T;
  });
}

async function readLedgerFromDisk(path: string): Promise<LedgerEvent[]> {
  let text = "";
  try {
    text = await readFile(path, "utf8");
  } catch (caught) {
    if ((caught as NodeJS.ErrnoException).code !== "ENOENT") throw caught;
  }
  const events = text
    .split("\n")
    .filter(Boolean)
    .map((line) => LedgerEventSchema.parse(JSON.parse(line)));
  validateLedgerChain(events);
  return events;
}

async function appendLedgerEntryOnDisk(
  path: string,
  request: AppendRequest,
): Promise<LedgerEvent> {
  const events = await readLedgerFromDisk(path);
  if (request.idempotencyKey) {
    const existing = events.find(
      (event) => event.payload.idempotencyKey === request.idempotencyKey,
    );
    if (existing) return existing;
  }
  const previous = events[events.length - 1];
  const { idempotencyKey, ...fields } = request;
  const payload = idempotencyKey
    ? { ...fields.payload, idempotencyKey }
    : fields.payload;
  const unsigned = {
    schema: "nightshift-proof/ledger-event-v1" as const,
    sequence: events.length + 1,
    ...fields,
    payload,
    payloadSha256: digest(payload),
    previousEventHash: previous ? previous.eventHash : GENESIS_HASH,
  };
  const event = LedgerEventSchema.parse({
    ...unsigned,
    eventHash: computeEventHash(unsigned as LedgerEvent),
  });
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await appendFile(path, `${JSON.stringify(event)}\n`, { mode: 0o600 });
  return event;
}

export class HashLinkedLedger {
  constructor(private readonly path: string) {}

  async append(request: AppendRequest): Promise<LedgerEvent> {
    return serializeLedgerAccess(this.path, () =>
      appendLedgerEntryOnDisk(this.path, request),
    );
  }

  async read(): Promise<LedgerEvent[]> {
    return serializeLedgerAccess(this.path, () =>
      readLedgerFromDisk(this.path),
    );
  }
}

export function verifyLedger(events: readonly LedgerEvent[]): void {
  validateLedgerChain(events);
}
