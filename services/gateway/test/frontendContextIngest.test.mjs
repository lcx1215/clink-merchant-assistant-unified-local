import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const script = path.join(packageRoot, 'scripts/ingest-frontend-context.mjs');

test('frontend context ingestion refuses symlinked output directories and files', async () => {
  const temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'support-agent-ingest-link-'));
  const sourceRoot = path.join(temporaryDirectory, 'source');
  const outside = path.join(temporaryDirectory, 'outside');
  await fs.mkdir(sourceRoot);
  await fs.mkdir(outside);
  await fs.writeFile(path.join(sourceRoot, 'page.js'), 'export const page = true;');

  try {
    await fs.symlink(outside, path.join(sourceRoot, '.assistant'), 'dir');
    let result = spawnSync(process.execPath, [script, sourceRoot], { encoding: 'utf8' });
    assert.notEqual(result.status, 0, result.stdout);
    assert.match(result.stderr, /frontend_context_output_symlink_forbidden/u);
    assert.equal(await fs.stat(outside).then(() => true), true);
    await assert.rejects(fs.stat(path.join(outside, 'frontend-context.json')), { code: 'ENOENT' });

    await fs.unlink(path.join(sourceRoot, '.assistant'));
    const outputDirectory = path.join(sourceRoot, '.assistant');
    const target = path.join(outside, 'preserve.json');
    await fs.mkdir(outputDirectory);
    await fs.writeFile(target, 'keep this file');
    await fs.symlink(target, path.join(outputDirectory, 'frontend-context.json'));
    result = spawnSync(process.execPath, [script, sourceRoot], { encoding: 'utf8' });
    assert.notEqual(result.status, 0, result.stdout);
    assert.equal(await fs.readFile(target, 'utf8'), 'keep this file');
  } finally {
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
  }
});
