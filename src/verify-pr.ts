import { SonarQubeClient, redactSecret } from "./adapters/sonarqube.js";
import { loadTargetConfig } from "./config/configuration.js";

const USAGE =
  "Usage: npm run verify-pr -- <pull-request> <candidate-sha> <source-issue-key> [target-config]";
const DEFAULT_CONFIG_PATH = "config/target.json";

interface VerificationInput {
  pullRequest: string;
  candidateSha: string;
  issueKey: string;
  configPath: string;
}

function readVerificationInput(): VerificationInput {
  const [pullRequest, candidateSha, issueKey, configPath] =
    process.argv.slice(2);
  if (!pullRequest || !candidateSha || !issueKey) {
    throw new TypeError(USAGE);
  }
  return {
    pullRequest,
    candidateSha,
    issueKey,
    configPath: configPath ?? DEFAULT_CONFIG_PATH,
  };
}

async function runSonarVerification(
  input: VerificationInput,
): Promise<unknown> {
  const target = await loadTargetConfig(input.configPath);
  const client = new SonarQubeClient({ baseUrl: target.sonarqube.baseUrl });
  return client.verifyPullRequest(
    { candidateSha: input.candidateSha, source: { issueKey: input.issueKey } },
    {
      organization: target.sonarqube.organization,
      projectKey: target.sonarqube.projectKey,
      pullRequest: input.pullRequest,
    },
  );
}

function emitVerificationResult(result: unknown): void {
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

function reportVerificationFailure(error: unknown): void {
  const detail = error instanceof Error ? error.message : "Unknown PR failure";
  process.stderr.write(
    `Read-only PR verification failed: ${redactSecret(detail, process.env.SONARQUBE_TOKEN)}\n`,
  );
  process.exitCode = 1;
}

try {
  emitVerificationResult(await runSonarVerification(readVerificationInput()));
} catch (error) {
  reportVerificationFailure(error);
}
