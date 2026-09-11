#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeKnowledgeBundle } from '../services/gateway/src/agent/knowledgeChunks.mjs';

const packageRoot = path.resolve(import.meta.dirname, '..');
const requested = process.argv.slice(2).filter(Boolean);
const relativePaths = requested.length > 0
  ? requested
  : [
      'knowledge/payments-support.json',
      'knowledge/clink-official-docs.json',
      'knowledge/clink-integ-skills.json',
      'knowledge/clink-payment-skills.json'
    ];
const results = [];

for (const relativePath of relativePaths) {
  const filePath = path.resolve(packageRoot, relativePath);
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

function portablePath(filePath) {
  const normalized = filePath.replaceAll(path.sep, '/');
  const marker = '/knowledge/';
  const index = normalized.indexOf(marker);
  if (index >= 0) return `knowledge/${normalized.slice(index + marker.length)}`;
  return path.posix.basename(normalized);
}
