#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const options = parseArgs(process.argv.slice(2));
const diff = diffArgsFor(options);
const retiredExactPaths = new Set([
  'config/routing.example.json',
  'services/gateway/package-lock.json',
  'scripts/demo-docs-qa.sh',
  'scripts/dev-cors-proxy.mjs',
  'scripts/generate-conversation-qa-candidates.mjs',
  'scripts/ingest-qa-sqlite.mjs',
  'scripts/install-frontend-widget.mjs',
  'scripts/nacos-url-only-registration-example.mjs',
  'scripts/promote-conversation-qa-candidates.mjs',
  'scripts/real-agent-demo-server.mjs',
  'scripts/smoke-agent-api-bff.mjs',
  'scripts/smoke-llm-runtime.sh',
  'scripts/smoke-local-product-fast.sh',
  'scripts/smoke-local-product-stack.sh',
  'scripts/smoke-real-agent-demo.sh',
  'scripts/start-ccswitch-demo.sh',
  'scripts/start-llm-demo.sh',
  'scripts/start-local-demo.sh',
  'scripts/start-local-frontend-agent.sh',
  'scripts/start-local-product-fast.sh',
  'scripts/start-local-product-stack.sh',
  'scripts/start-public-preview.sh',
  'scripts/start-real-agent-demo.sh',
  'scripts/watch-runtime-sqlite.mjs'
]);
const retiredPrefixes = [
  'apps/',
  'config/openapi/',
  'deploy/argocd/',
  'deploy/helm/',
  'deploy/k8s/',
  'docs/',
  'exports/',
  'integrations/dashboard/',
  'integrations/java-gateway/',
  'ops/',
  'registry/',
  'scripts/lib/',
  'browser-extension/',
  'browser/'
];
const allowedExactPaths = new Set([
  '.dockerignore',
  '.env.example',
  '.npmrc',
  'AGENTS.md',
  'README.md',
  'docker-compose.yml',
  'package.json',
  'package-lock.json',
  'production-manifest.json',
  'deploy/Dockerfile',
  'deploy/env/test.env',
  'deploy/start.sh',
  'services/gateway/Dockerfile',
  'services/gateway/package.json',
  'scripts/check-branch-version.mjs',
  'scripts/check-lightweight-push-candidate.mjs',
  'scripts/check-node-version.mjs',
  'scripts/check-portable.sh',
  'scripts/eval-real-model-smoke.mjs',
  'scripts/eval-context-quality.mjs',
  'scripts/smoke-customer-support-agent-gateway.mjs',
  'scripts/verify-customer-support-agent-gateway.mjs',
  'scripts/verify-internal-agent-topology.mjs',
  'scripts/verify-release.sh',
  'scripts/verify-upload-ready.sh',
  'verification/context-scenarios.json',
  'verification/knowledge-golden-set.json'
]);
const rows = execFileSync('git', diff.args, { cwd: root, encoding: 'utf8' })
  .trim()
  .split('\n')
  .filter(Boolean)
  .map(parseNameStatus);

if (rows.length === 0) {
  console.log(`No ${options.label} files to check for lightweight push candidate.`);
  process.exit(0);
}

const errors = [];
let regularBytes = 0;
const maxFileBytes = 750 * 1024;
const maxTotalBytes = 1000 * 1024;
for (const row of rows) {
  const file = row.path;
  const status = row.status;
  const deleted = isDeleted(status);
  if (row.paths.some((item) => isMarkdown(item) && !allowedExactPaths.has(item))) {
    errors.push(`${status}\t${file}\tMarkdown is local-only and must not enter a push candidate.`);
    continue;
  }
  if (row.paths.some(isRetiredOrHeavyPath)) {
    const leavesRetiredPath = isRename(status) && !isRetiredOrHeavyPath(file);
    if (deleted) continue;
    if (!leavesRetiredPath) {
      errors.push(`${status}\t${file}\tRetired or heavy path may only be deleted from the lightweight candidate.`);
      continue;
    }
  }
  if (isRetiredOrHeavyPath(file)) {
    errors.push(`${status}\t${file}\tRetired or heavy path may only be deleted from the lightweight candidate.`);
    continue;
  }
  if (!isAllowedPath(file)) {
    errors.push(`${status}\t${file}\tPath is not part of the lightweight backend/runtime candidate.`);
    continue;
  }
  if (!isAllowedFileShape(file)) {
    errors.push(`${status}\t${file}\tFile type is not allowed for the lightweight backend/runtime candidate.`);
    continue;
  }
  if (!deleted) {
    const size = fileSize(file, diff.snapshot);
    regularBytes += size;
    if (size > maxFileBytes) {
      errors.push(`${status}\t${file}\tFile is ${size} byte(s), above the ${maxFileBytes} byte lightweight limit.`);
    }
  }
}

if (regularBytes > maxTotalBytes) {
  errors.push(`TOTAL\t${regularBytes}\tRegular candidate files are above the ${maxTotalBytes} byte lightweight limit.`);
}
if (errors.length > 0) {
  console.error(`Lightweight ${options.label} candidate check failed:`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(
  `Lightweight ${options.label} candidate check passed: ${rows.length} path(s), `
  + `${regularBytes} byte(s).`
);

function parseArgs(args) {
  let mode = 'staged';
  let range = '';
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--staged') {
      mode = 'staged';
      range = '';
    } else if (arg === '--worktree') {
      mode = 'worktree';
      range = '';
    } else if (arg === '--range') {
      mode = 'range';
      range = args[index + 1] || '';
      index += 1;
    } else if (arg.startsWith('--range=')) {
      mode = 'range';
      range = arg.slice('--range='.length);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  if (mode === 'range' && !range.trim()) {
    throw new Error('Missing value for --range, for example --range origin/test..HEAD');
  }
  if (mode === 'range') parseCommitRange(range);
  return {
    mode,
    range,
    label: mode === 'range' ? `range ${range}` : mode
  };
}

function diffArgsFor(options) {
  if (options.mode === 'worktree') {
    return {
      args: ['diff', '--name-status'],
      snapshot: { kind: 'worktree' }
    };
  }
  if (options.mode === 'range') {
    const { baseRef, comparison, headRef } = parseCommitRange(options.range);
    const base = resolveCommitReference(baseRef);
    const head = resolveCommitReference(headRef);
    const diffBase = comparison === '...'
      ? resolveMergeBase(base, head)
      : base;
    return {
      args: ['diff', '--name-status', diffBase, head, '--'],
      snapshot: { kind: 'commit', revision: head }
    };
  }
  return {
    args: ['diff', '--cached', '--name-status'],
    snapshot: { kind: 'index' }
  };
}

function parseCommitRange(value) {
  const range = String(value || '');
  const match = range.match(/^([^\s]+?)(\.\.\.|\.\.)([^\s]+)$/u);
  if (!match || range.length > 512) {
    throw new Error('Invalid --range value; expected <base>..<head> or <base>...<head>');
  }
  return { baseRef: match[1], comparison: match[2], headRef: match[3] };
}

function resolveCommitReference(reference) {
  try {
    const resolved = execFileSync(
      'git',
      ['rev-parse', '--verify', '--end-of-options', `${reference}^{commit}`],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();
    if (!/^[0-9a-f]{40,64}$/iu.test(resolved)) throw new Error('not a commit');
    return resolved;
  } catch {
    throw new Error('Invalid --range value; both references must resolve to commits');
  }
}

function resolveMergeBase(base, head) {
  try {
    const resolved = execFileSync('git', ['merge-base', base, head], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim();
    if (!/^[0-9a-f]{40,64}$/iu.test(resolved)) throw new Error('not a commit');
    return resolved;
  } catch {
    throw new Error('Invalid --range value; references have no merge base');
  }
}

function parseNameStatus(line) {
  const parts = line.split('\t');
  const status = parts[0] || '';
  const paths = (status.startsWith('R') || status.startsWith('C'))
    ? [parts[1], parts[2]]
    : [parts[1]];
  const normalizedPaths = paths.map(normalizePath).filter(Boolean);
  return {
    status,
    path: normalizedPaths[normalizedPaths.length - 1] || '',
    paths: normalizedPaths
  };
}

function normalizePath(file) {
  return String(file || '').replace(/\\/g, '/').replace(/^\.\/+/, '');
}

function isMarkdown(file) {
  return /\.(md|mdx|markdown)$/iu.test(file);
}

function isDeleted(status) {
  return status.startsWith('D');
}

function isRename(status) {
  return status.startsWith('R');
}

function isRetiredOrHeavyPath(file) {
  if (retiredExactPaths.has(file)) return true;
  return retiredPrefixes.some(prefix => file.startsWith(prefix));
}

function isAllowedPath(file) {
  if (allowedExactPaths.has(file)) return true;
  return [
    'config/agents/',
    'knowledge/',
    'services/gateway/src/',
    'services/gateway/test/',
    'verification/postman/'
  ].some(prefix => file.startsWith(prefix));
}

function isAllowedFileShape(file) {
  if (allowedExactPaths.has(file)) return true;
  if (file.startsWith('config/agents/')) return path.extname(file) === '.json';
  if (file.startsWith('knowledge/')) return path.extname(file) === '.json';
  if (file.startsWith('services/gateway/src/')) return path.extname(file) === '.mjs';
  if (file.startsWith('services/gateway/test/')) return path.extname(file) === '.mjs';
  if (file.startsWith('verification/postman/')) return path.extname(file) === '.json';
  return false;
}

function fileSize(file, snapshot = { kind: 'worktree' }) {
  if (snapshot.kind === 'commit' || snapshot.kind === 'index') {
    const object = snapshot.kind === 'commit'
      ? `${snapshot.revision}:${file}`
      : `:${file}`;
    try {
      const size = Number(execFileSync('git', ['cat-file', '-s', object], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore']
      }).trim());
      if (!Number.isSafeInteger(size) || size < 0) throw new Error('invalid blob size');
      return size;
    } catch {
      throw new Error(`Unable to measure candidate blob: ${file}`);
    }
  }
  if (!file || !fs.existsSync(path.join(root, file))) return 0;
  return fs.statSync(path.join(root, file)).size;
}
