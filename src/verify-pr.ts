import { SonarQubeClient, redactSecret } from "./adapters/sonarqube.js";
import { loadTargetConfig } from "./config/configuration.js";

async function verify(): Promise<void> {
  const [pullRequest, candidateSha, issueKey] = process.argv.slice(2);
  if (!pullRequest || !candidateSha || !issueKey) {
    throw new TypeError(
      "Usage: npm run verify-pr -- <pull-request> <candidate-sha> <source-issue-key> [target-config]",
    );
  }
  const target = await loadTargetConfig(
    process.argv[5] ?? "config/target.json",
  );
  const client = new SonarQubeClient({ baseUrl: target.sonarqube.baseUrl });
  const result = await client.verifyPullRequest(
    { candidateSha, source: { issueKey } },
    {
      organization: target.sonarqube.organization,
      projectKey: target.sonarqube.projectKey,
      pullRequest,
    },
  );
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

try {
  await verify();
} catch (error) {
  const detail = error instanceof Error ? error.message : "Unknown PR failure";
  process.stderr.write(
    `Read-only PR verification failed: ${redactSecret(detail, process.env.SONARQUBE_TOKEN)}\n`,
  );
  process.exitCode = 1;
}
