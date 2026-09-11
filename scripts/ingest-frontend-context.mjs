#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const args = parseArgs(process.argv.slice(2));
const root = path.resolve(args.root || args._[0] || process.cwd());
const output = path.resolve(args.output || path.join(root, '.assistant/frontend-context.json'));
const maxFiles = numberArg(args.maxFiles, 500);
const maxBytes = numberArg(args.maxBytes, 80_000);
const maxContentChars = numberArg(args.maxContentChars, 10_000);

const includeExtensions = new Set([
  '.js', '.jsx', '.ts', '.tsx', '.vue', '.svelte',
  '.html', '.md', '.mdx', '.json', '.yml', '.yaml'
]);

const excludedDirs = new Set([
  '.git', '.hg', '.svn', '.next', '.nuxt', '.output', '.turbo',
  '.vercel', '.cache', '.assistant', 'node_modules', 'dist', 'build',
  'coverage', 'tmp', 'temp', '.tmp', 'logs'
]);

const excludedFileNames = new Set([
  '.env', '.env.local', '.env.development', '.env.production',
  'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'
]);

main().catch((error) => {
  console.error(`frontend_context_ingest_failed code=${error.code || error.message}`);
  process.exit(1);
});

async function main() {
  const files = [];
  await walk(root, files);
  files.sort((a, b) => a.localeCompare(b));

  const documents = [];
  for (const filePath of files.slice(0, maxFiles)) {
    const stat = await fs.stat(filePath);
    if (!stat.isFile() || stat.size > maxBytes) continue;
    const raw = await fs.readFile(filePath, 'utf8');
    const redacted = redactSecrets(raw).slice(0, maxContentChars);
    const relativePath = portableRelative(root, filePath);
    documents.push(documentFromFile({ relativePath, content: redacted }));
  }

  await fs.mkdir(path.dirname(output), { recursive: true });
  await fs.writeFile(output, `${JSON.stringify({
    version: 1,
    generated_at: new Date().toISOString(),
    source_root_name: path.basename(root),
    documents
  }, null, 2)}\n`, 'utf8');

  console.log(`frontend_context_ingest status=ok files=${documents.length} output=${output}`);
}

async function walk(dir, files) {
  if (files.length >= maxFiles) return;
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (files.length >= maxFiles) return;
    if (entry.name.startsWith('.') && entry.name !== '.well-known') {
      if (entry.isDirectory() || excludedFileNames.has(entry.name)) continue;
    }
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (excludedDirs.has(entry.name)) continue;
      await walk(fullPath, files);
      continue;
    }
    if (!entry.isFile()) continue;
    if (excludedFileNames.has(entry.name)) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (!includeExtensions.has(ext)) continue;
    if (looksSensitivePath(fullPath)) continue;
    files.push(fullPath);
  }
}

function documentFromFile({ relativePath, content }) {
  const ext = path.extname(relativePath).toLowerCase();
  const module = moduleFromPath(relativePath);
  const title = titleFromContent(relativePath, content);
  const route = routeFromPath(relativePath);
  const keywords = keywordsFromPathAndContent(relativePath, content);
  const id = `frontend-${hashId(relativePath)}`;

  return {
    schema_version: 'assistant.frontend_context.v1',
    id,
    module,
    intent: 'frontend_context',
    title,
    category: 'frontend_context',
    source: 'frontend_repository_context',
    source_kind: 'frontend_file',
    url: route || relativePath,
    tags: [
      'frontend_context',
      ext.replace(/^\./, '') || 'file',
      module,
      route ? 'route' : ''
    ].filter(Boolean),
    keywords,
    summary: summarizeContent(content),
    content: [
      `path: ${relativePath}`,
      route ? `route: ${route}` : '',
      content
    ].filter(Boolean).join('\n\n')
  };
}

function titleFromContent(relativePath, content) {
  const heading = content.match(/^#\s+(.+)$/m)?.[1]
    || content.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]
    || content.match(/(?:export\s+)?(?:const|let|var)\s+([A-Z][A-Za-z0-9_]+)\s*=/)?.[1]
    || content.match(/function\s+([A-Z][A-Za-z0-9_]+)/)?.[1];
  return String(heading || relativePath).trim().slice(0, 140);
}

function moduleFromPath(relativePath) {
  const parts = relativePath.split('/');
  const meaningful = parts.find((part) => /^(app|pages|routes|views|features|modules|src|skills|docs)$/i.test(part));
  if (meaningful && parts[parts.indexOf(meaningful) + 1]) {
    return parts[parts.indexOf(meaningful) + 1].replace(/\.[^.]+$/, '');
  }
  return parts.length > 1 ? parts[0] : 'frontend';
}

function routeFromPath(relativePath) {
  const normalized = relativePath.replace(/\\/g, '/');
  const routeRoot = normalized.match(/(?:^|\/)(app|pages|routes|views)\/(.+)$/);
  if (!routeRoot) return '';
  let route = routeRoot[2]
    .replace(/\.(page|route|view|component)?\.(tsx|ts|jsx|js|vue|svelte|mdx?)$/i, '')
    .replace(/\.(tsx|ts|jsx|js|vue|svelte|mdx?)$/i, '')
    .replace(/\/index$/i, '')
    .replace(/\[[^\]]+\]/g, ':param')
    .replace(/\([^)]*\)\//g, '');
  if (!route || route === 'index') return '/';
  return `/${route}`;
}

function keywordsFromPathAndContent(relativePath, content) {
  const values = [
    ...relativePath.split(/[\/._-]+/),
    ...(content.match(/[A-Za-z][A-Za-z0-9_]{2,}/g) || []).slice(0, 80),
    ...(content.match(/[\p{Script=Han}]{2,}/gu) || []).slice(0, 80)
  ];
  return [...new Set(values.map((value) => String(value).toLowerCase()).filter(Boolean))].slice(0, 120);
}

function summarizeContent(content) {
  return content
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);
}

function redactSecrets(value) {
  return String(value || '')
    .replace(/(api[_-]?key|secret|token|password|authorization|cookie)\s*[:=]\s*['"`]?[^'"`\s,;]+/giu, '$1=[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{12,}/g, 'Bearer [redacted]')
    .replace(/sk-[A-Za-z0-9_-]{12,}/g, 'sk-[redacted]')
    .replace(/(?:AKIA|ASIA)[A-Z0-9]{16}/g, '[redacted-aws-key]');
}

function looksSensitivePath(filePath) {
  return /(^|\/)(secrets?|credentials?|private|certs?)(\/|$)/i.test(filePath)
    || /\.(pem|key|p12|pfx|crt|cer)$/i.test(filePath)
    || /(^|\/)\.env(\.|$)/i.test(filePath);
}

function portableRelative(base, filePath) {
  return path.relative(base, filePath).split(path.sep).join('/');
}

function hashId(value) {
  return crypto.createHash('sha1').update(value).digest('hex').slice(0, 12);
}

function parseArgs(argv) {
  const parsed = { _: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith('--')) {
      parsed._.push(arg);
      continue;
    }
    const key = arg.slice(2);
    const next = argv[index + 1];
    if (!next || next.startsWith('--')) {
      parsed[key] = true;
      continue;
    }
    parsed[key] = next;
    index += 1;
  }
  return parsed;
}

function numberArg(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
