import { spawnSync } from "node:child_process";

const npmExecPath = process.env.npm_execpath;
const npmCommand = npmExecPath
  ? process.execPath
  : process.platform === "win32"
    ? "npm.cmd"
    : "npm";

function runNpm(args, { allowAuditFindings = false } = {}) {
  const commandArgs = npmExecPath ? [npmExecPath, ...args] : args;
  const result = spawnSync(npmCommand, commandArgs, {
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024,
    shell: !npmExecPath && process.platform === "win32"
  });

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0 && !allowAuditFindings) {
    throw new Error(result.stderr || `npm ${args.join(" ")} exited with ${result.status}`);
  }

  return result;
}

function getAuditReport() {
  const result = runNpm(["audit", "--json"], { allowAuditFindings: true });
  let report;

  try {
    report = JSON.parse(result.stdout);
  } catch {
    throw new Error(result.stderr || "npm audit did not return a valid report");
  }

  if (report.error || !report.metadata?.vulnerabilities) {
    throw new Error(report.error?.summary || "npm audit returned an incomplete report");
  }
  return report;
}

function criticalPackages(report) {
  return Object.entries(report.vulnerabilities || {})
    .filter(([, vulnerability]) => vulnerability.severity === "critical")
    .map(([name, vulnerability]) => ({
      name,
      fixAvailable: vulnerability.fixAvailable
    }));
}

function main() {
  const initialReport = getAuditReport();
  const critical = criticalPackages(initialReport);

  if (critical.length === 0) {
    console.log("No critical npm vulnerabilities found.");
    return;
  }

  const safeFixes = critical.filter(({ fixAvailable }) => fixAvailable === true);
  const manualFixes = critical.filter(({ fixAvailable }) => fixAvailable !== true);

  if (safeFixes.length > 0) {
    const packages = safeFixes.map(({ name }) => name);
    console.log(`Updating critical packages with compatible fixes: ${packages.join(", ")}`);
    runNpm(["update", ...packages]);
  }

  const remaining = criticalPackages(getAuditReport());
  if (manualFixes.length > 0 || remaining.length > 0) {
    const names = [...new Set([
      ...manualFixes.map(({ name }) => name),
      ...remaining.map(({ name }) => name)
    ])];
    throw new Error(
      `Critical vulnerabilities remain or require a breaking/manual update: ${names.join(", ")}`
    );
  }

  console.log("All fixable critical npm vulnerabilities were resolved.");
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
