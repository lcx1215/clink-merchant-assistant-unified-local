import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptPath = fileURLToPath(import.meta.url);
const packageRoot = path.resolve(path.dirname(scriptPath), '..');

const branchVersions = new Map([
  ['main', '2.2.2'],
  ['test', '2.2.3-SNAPSHOT'],
  ['uat', '2.2.4-SNAPSHOT'],
  ['staging', '2.2.5-SNAPSHOT']
]);

export function normalizeBranch(rawBranch) {
  return String(rawBranch || '')
    .trim()
    .replace(/^refs\/heads\//, '')
    .replace(/^remotes\/origin\//, '')
    .replace(/^origin\//, '');
}

export function expectedVersionForBranch(rawBranch) {
  const branch = normalizeBranch(rawBranch);
  if (!branch) {
    throw new Error('Unable to determine the current branch.');
  }
  return branchVersions.get(branch) || '2.2.2';
}

function detectBranch() {
  if (process.env.CI_COMMIT_BRANCH) {
    return normalizeBranch(process.env.CI_COMMIT_BRANCH);
  }

  return normalizeBranch(
    execFileSync('git', ['branch', '--show-current'], {
      cwd: packageRoot,
      encoding: 'utf8'
    })
  );
}

function readJson(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(packageRoot, relativePath), 'utf8'));
}

function collectVersionSlots() {
  const rootPackage = readJson('package.json');
  const rootLock = readJson('package-lock.json');
  const gatewayPackage = readJson('services/gateway/package.json');

  return [
    ['package.json.version', rootPackage.version],
    ['package-lock.json.version', rootLock.version],
    ['package-lock.json packages[""].version', rootLock.packages?.['']?.version],
    [
      'package-lock.json packages["services/gateway"].version',
      rootLock.packages?.['services/gateway']?.version
    ],
    ['services/gateway/package.json.version', gatewayPackage.version]
  ];
}

function main() {
  const branch = detectBranch();
  const expectedVersion = expectedVersionForBranch(branch);
  const mismatches = collectVersionSlots().filter(([, version]) => version !== expectedVersion);

  if (mismatches.length > 0) {
    console.error(`Branch ${branch} requires version ${expectedVersion}:`);
    for (const [slot, version] of mismatches) {
      console.error(`- ${slot}: ${version ?? '<missing>'}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log(`Branch version check passed: ${branch} -> ${expectedVersion}.`);
}

if (path.resolve(process.argv[1] || '') === scriptPath) {
  main();
}
