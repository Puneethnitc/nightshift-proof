// TEST ONLY: deterministic Tirion CLI stand-in. It never loads a provider or model.
import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

function argument(name: string): string {
  const index = process.argv.indexOf(name);
  const value = index < 0 ? undefined : process.argv[index + 1];
  if (!value) throw new Error(`Missing stand-in argument ${name}`);
  return value;
}

const worktree = argument("--cd");
const resultPath = argument("--result-file");
const capturePath = process.env.TIRION_TEST_STANDIN_CAPTURE;
if (!capturePath) throw new Error("Missing stand-in capture path");
const scenario = process.env.TIRION_TEST_STANDIN_SCENARIO ?? "success";
const countPath = process.env.TIRION_TEST_STANDIN_COUNT;
if (countPath) {
  await mkdir(dirname(countPath), { recursive: true });
  await appendFile(countPath, "invoked\n");
}
let task = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) task += String(chunk);
await mkdir(dirname(capturePath), { recursive: true });
await writeFile(
  capturePath,
  `${JSON.stringify(
    {
      argv: process.argv.slice(2),
      task,
      environment: {
        explicitMarker: process.env.TIRION_TEST_EXPLICIT ?? null,
        hostSecretPresent: "NIGHTSHIFT_TEST_HOST_SECRET" in process.env,
        publisherTokenPresent: "GH_TOKEN" in process.env,
      },
    },
    null,
    2,
  )}\n`,
);

if (scenario === "forbidden") {
  const path = join(worktree, ".github/workflows/test-only.yml");
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, "test-only: forbidden\n");
} else {
  const addition = scenario === "diff-bound" ? "one\ntwo\n" : "fixed\n";
  await writeFile(join(worktree, "src/example.ts"), `original\n${addition}`);
}

if (scenario === "timeout" || scenario === "crash") {
  const readyPath = process.env.TIRION_TEST_CRASH_READY;
  if (scenario === "crash" && readyPath) {
    await mkdir(dirname(readyPath), { recursive: true });
    await writeFile(readyPath, "ready\n");
  }
  if (scenario === "crash") {
    // TEST ONLY: wait for the parent fixture to be abruptly killed, then exit.
    const originalParent = process.ppid;
    const deadline = Date.now() + 30_000;
    while (process.ppid === originalParent && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    process.exit(1);
  }
  // The supervisor must terminate this deterministic child; no provider timer is involved.
  await new Promise((resolve) => setTimeout(resolve, 60_000));
}

const result =
  scenario === "invalid"
    ? { outcome: { status: "invalid" } }
    : {
        session_id: "test-only-tirion-session",
        outcome: { status: "completed" },
        exit_classification: "success",
        usage: { modelRequests: 0 },
      };
await mkdir(dirname(resultPath), { recursive: true });
await writeFile(resultPath, `${JSON.stringify(result)}\n`);
process.stdout.write(`${JSON.stringify(result)}\n`);
process.stderr.write("TEST ONLY: deterministic Tirion stand-in\n");
