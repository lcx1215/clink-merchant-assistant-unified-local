#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { normalizeKnowledgeBundle } from '../services/gateway/src/agent/knowledgeChunks.mjs';

const packageRoot = path.resolve(import.meta.dirname, '..');

export async function resolveKnowledgeBundlePath(root, requestedPath) {
  if (!requestedPath || path.isAbsolute(requestedPath)) {
    throw new Error('knowledge_path_out_of_scope');
  }
  const knowledgeRoot = await fs.realpath(path.join(root, 'knowledge'));
  const candidate = path.resolve(root, requestedPath);
  if (path.extname(candidate).toLowerCase() !== '.json') {
    throw new Error('knowledge_path_out_of_scope');
  }

  const filePath = await fs.realpath(candidate);
  if (path.extname(filePath).toLowerCase() !== '.json') {
    throw new Error('knowledge_path_out_of_scope');
  }
  const relative = path.relative(knowledgeRoot, filePath);
  if (
    relative === ''
    || relative === '..'
    || relative.startsWith(`..${path.sep}`)
    || path.isAbsolute(relative)
  ) {
    throw new Error('knowledge_path_out_of_scope');
  }
  const stat = await fs.stat(filePath);
  if (!stat.isFile()) throw new Error('knowledge_path_out_of_scope');
  return filePath;
}

async function main() {
  const requested = process.argv.slice(2).filter(Boolean);
  const relativePaths = requested.length > 0
    ? requested
    : ['knowledge/support-knowledge.example.json'];
  const results = [];

  for (const relativePath of relativePaths) {
    const filePath = await resolveKnowledgeBundlePath(packageRoot, relativePath);
    const bundle = JSON.parse(await fs.readFile(filePath, 'utf8'));
    const normalized = normalizeKnowledgeBundle(bundle, {
      sourcePath: portablePath(filePath)
    });
    await fs.writeFile(filePath, `${JSON.stringify(normalized, null, 2)}\n`);
    results.push({
      file: portablePath(filePath),
      before: Array.isArray(bundle.documents) ? bundle.documents.length : 0,
      after: normalized.documents.length,
      max_chunk_chars: normalized.index.max_chunk_chars
    });
  }

  console.log(JSON.stringify({
    ok: true,
    schema_version: 'knowledge.chunk.v2',
    files: results
  }, null, 2));
}

function portablePath(filePath) {
  const normalized = filePath.replaceAll(path.sep, '/');
  const marker = '/knowledge/';
  const index = normalized.indexOf(marker);
  return index >= 0
    ? `knowledge/${normalized.slice(index + marker.length)}`
    : path.posix.basename(normalized);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(error?.message || 'knowledge_bundle_normalize_failed');
    process.exitCode = 1;
  });
}
