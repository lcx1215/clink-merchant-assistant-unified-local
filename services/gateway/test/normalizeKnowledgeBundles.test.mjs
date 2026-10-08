import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { resolveKnowledgeBundlePath } from '../../../scripts/normalize-knowledge-bundles.mjs';

test('knowledge bundle normalization only resolves JSON files under the knowledge directory', async () => {
  const temporaryRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'support-agent-knowledge-path-'));
  const packageRoot = path.join(temporaryRoot, 'package');
  const knowledgeRoot = path.join(packageRoot, 'knowledge');
  const bundlePath = path.join(knowledgeRoot, 'support.json');
  const outsidePath = path.join(temporaryRoot, 'outside.json');
  const symlinkPath = path.join(knowledgeRoot, 'linked.json');

  try {
    await fs.mkdir(knowledgeRoot, { recursive: true });
    await fs.writeFile(bundlePath, '{"documents":[]}\n');
    await fs.writeFile(outsidePath, '{"documents":[]}\n');
    await fs.symlink(outsidePath, symlinkPath);

    assert.equal(
      await resolveKnowledgeBundlePath(packageRoot, 'knowledge/support.json'),
      await fs.realpath(bundlePath)
    );
    await assert.rejects(
      resolveKnowledgeBundlePath(packageRoot, '../outside.json'),
      /knowledge_path_out_of_scope/u
    );
    await assert.rejects(
      resolveKnowledgeBundlePath(packageRoot, 'knowledge/linked.json'),
      /knowledge_path_out_of_scope/u
    );
    await assert.rejects(
      resolveKnowledgeBundlePath(packageRoot, 'knowledge/notes.md'),
      /knowledge_path_out_of_scope/u
    );
  } finally {
    await fs.rm(temporaryRoot, { recursive: true, force: true });
  }
});
