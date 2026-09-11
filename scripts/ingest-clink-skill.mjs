#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeKnowledgeBundle } from '../services/gateway/src/agent/knowledgeChunks.mjs';

const packageRoot = path.resolve(import.meta.dirname, '..');
const defaultOutput = path.join(packageRoot, 'knowledge/clink-integ-skills.json');
const defaultSourceUrl = 'https://github.com/clinkbillcom/clink-integ-skills';
const args = parseArgs(process.argv.slice(2));
const inputRoot = path.resolve(args.input || args.source || '');
const outputPath = path.resolve(args.output || defaultOutput);
const ingestedAt = new Date().toISOString();

if (!inputRoot || inputRoot === process.cwd()) {
  throw new Error('missing_input: pass --input <path-to-clink-integ-skills>');
}

const sourceFiles = [
  'SKILL.md',
  'references/retrieval-protocol.md',
  'references/clink-integ-cli-integration.md',
  'references/validation-workflow.md',
  'references/standard-integration.md',
  'references/elements-integration.md',
  'references/generic-agent-integration.md',
  'references/agent-integration.md',
  'references/new-user-onboarding.md',
  'references/environment-strategy.md',
  'references/review-checklist.md',
  'references/output-artifacts.md',
  'templates/webhook-handler-checklist.md',
  'templates/standard-integration-checklist.md',
  'templates/agent-handoff-contract.json',
  'vendor/clink-integ-cli/manifest.json',
  'vendor/clink-integ-cli/VERSION'
];

const sourceCommit = await readGitCommit(inputRoot);
const sourceShort = sourceCommit ? sourceCommit.slice(0, 7) : '';
const documents = [];

for (const relativePath of sourceFiles) {
  const absolutePath = path.join(inputRoot, relativePath);
  let raw = '';
  try {
    raw = await fs.readFile(absolutePath, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') continue;
    throw error;
  }

  if (relativePath.endsWith('.json')) {
    documents.push(buildJsonDocument({ relativePath, raw, ingestedAt }));
    continue;
  }

  const sections = splitMarkdownSections(raw);
  for (const section of sections) {
    const content = cleanContent(section.content);
    if (!content) continue;
    const category = classifySkillCategory(relativePath, section.title, content);
    documents.push({
      id: `skill-${slugify(relativePath)}-${slugify(section.title)}`,
      title: section.title === path.basename(relativePath) ? titleFromPath(relativePath) : section.title,
      category,
      tags: buildSkillTags(relativePath, section.title, content, category),
      keywords: buildKeywords(relativePath, section.title, content),
      url: `${defaultSourceUrl}/blob/main/${relativePath}`,
      source: 'clink_integ_skills',
      source_kind: 'skill-reference',
      source_file: relativePath,
      source_commit: sourceCommit || null,
      source_ref: sourceShort || null,
      environment: classifyEnvironment(content),
      sensitivity: classifySensitivity(section.title, content),
      summary: summarizeContent(content),
      canonical_question: canonicalQuestion(category, section.title),
      evidence: buildEvidence(content),
      content,
      last_verified_at: ingestedAt
    });
  }
}

const bundle = normalizeKnowledgeBundle({
  version: 1,
  source: {
    type: 'clink_integ_skills_public_repo',
    repository: defaultSourceUrl,
    source_commit: sourceCommit || null,
    source_ref: sourceShort || null,
    ingested_at: ingestedAt,
    note: 'Owned knowledge derived from public skill instructions. The vendor CLI is not copied into product runtime and is not executed by this package.'
  },
  boundary: {
    default_runtime_execution: 'blocked',
    allowed_default_use: ['docs-guidance', 'read-only-validation', 'protected-dry-run-operator-plan'],
    forbidden_default_use: ['raw-secret-storage', 'CLI-execution', 'webhook-registration', 'payment-execution', 'refund-execution', 'production-go-live-approval']
  },
  index: {
    source_files: sourceFiles.length,
    documents: documents.length,
    categories: summarizeCategories(documents)
  },
  documents
}, {
  sourcePath: `knowledge/${path.basename(outputPath)}`
});

await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, `${JSON.stringify(bundle, null, 2)}\n`);

console.log(JSON.stringify({
  ok: true,
  source: inputRoot,
  output: outputPath,
  documents: bundle.documents.length,
  source_commit: sourceCommit || null
}, null, 2));

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item.startsWith('--')) {
      const key = item.slice(2).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
      parsed[key] = argv[index + 1] && !argv[index + 1].startsWith('--')
        ? argv[++index]
        : true;
    }
  }
  return parsed;
}

async function readGitCommit(cwd) {
  try {
    const gitDir = await resolveGitDir(cwd);
    const head = (await fs.readFile(path.join(gitDir, 'HEAD'), 'utf8')).trim();
    if (!head.startsWith('ref:')) return head;
    const refPath = head.slice('ref:'.length).trim();
    return (await fs.readFile(path.join(gitDir, refPath), 'utf8')).trim();
  } catch {
    return '';
  }
}

async function resolveGitDir(cwd) {
  const dotGit = path.join(cwd, '.git');
  const stat = await fs.stat(dotGit);
  if (stat.isDirectory()) return dotGit;
  const value = await fs.readFile(dotGit, 'utf8');
  const match = value.match(/^gitdir:\s*(.+)\s*$/m);
  if (!match) throw new Error('invalid_gitdir_file');
  return path.resolve(cwd, match[1]);
}

function splitMarkdownSections(raw) {
  const lines = stripFrontmatter(String(raw || '')).split(/\r?\n/);
  const sections = [];
  let current = {
    title: '',
    body: []
  };

  for (const line of lines) {
    const heading = line.match(/^(#{1,3})\s+(.+?)\s*$/);
    if (heading) {
      if (current.title || current.body.join('').trim()) sections.push(current);
      current = {
        title: heading[2].trim(),
        body: []
      };
      continue;
    }
    current.body.push(line);
  }
  if (current.title || current.body.join('').trim()) sections.push(current);
  return sections.map((section, index) => ({
    title: section.title || `Section ${index + 1}`,
    content: section.body.join('\n')
  }));
}

function stripFrontmatter(value) {
  return value.replace(/^---\n[\s\S]*?\n---\n?/, '');
}

function buildJsonDocument({ relativePath, raw, ingestedAt: ingestedAtValue }) {
  const parsed = JSON.parse(raw);
  const content = cleanContent(JSON.stringify(parsed, null, 2));
  const category = relativePath.includes('agent-handoff') ? 'payment_handoff_contract' : 'cli_bundle';
  return {
    id: `skill-${slugify(relativePath)}`,
    title: titleFromPath(relativePath),
    category,
    tags: buildSkillTags(relativePath, titleFromPath(relativePath), content, category),
    keywords: buildKeywords(relativePath, titleFromPath(relativePath), content),
    url: `${defaultSourceUrl}/blob/main/${relativePath}`,
    source: 'clink_integ_skills',
    source_kind: 'skill-template',
    source_file: relativePath,
    environment: classifyEnvironment(content),
    sensitivity: classifySensitivity(relativePath, content),
    summary: summarizeContent(content),
    canonical_question: canonicalQuestion(category, titleFromPath(relativePath)),
    evidence: buildEvidence(content),
    content,
    last_verified_at: ingestedAtValue
  };
}

function cleanContent(value) {
  return String(value || '')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?|\n?```/g, ' '))
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/(?:sk|pk|rk|whsec)_[A-Za-z0-9_-]{8,}/gi, (match) => `${match.split('_')[0]}_<redacted>`)
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer <redacted>')
    .replace(/(api[_-]?key|token|secret|password|otp)=([A-Za-z0-9._-]+)/gi, '$1=<redacted>')
    .replace(/[*_`]+/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function classifySkillCategory(relativePath, title, content) {
  const text = `${relativePath} ${title} ${content}`.toLowerCase();
  const tests = [
    ['operator_cli', ['clink-integ-cli', 'vendor/clink-integ-cli', 'auth secret set', 'webhook endpoint ensure', 'catalog import', 'smoke-test', 'doctor']],
    ['webhook_validation', ['webhook', 'x-clink-signature', 'x-clink-timestamp', 'hmac', 'out-of-order']],
    ['payment_handoff_contract', ['payment handoff', 'confirm_tool', '402 payment required', 'agentic-payment-skills']],
    ['standard_integration', ['standard integration', 'checkout session', 'subscription route', 'merchant backend']],
    ['elements_integration', ['elements', 'loadclinkelements', 'publishable key', 'iframe']],
    ['onboarding', ['new user onboarding', 'initialize key', 'invite code']],
    ['retrieval_protocol', ['retrieval protocol', 'load_official_docs', 'llms-full']],
    ['review_gate', ['review checklist', 'production validation', 'output artifacts']]
  ];
  return tests.find(([, terms]) => terms.some((term) => text.includes(term)))?.[0] || 'skill_guidance';
}

function classifyEnvironment(content) {
  const text = String(content || '').toLowerCase();
  const environments = [];
  if (text.includes('sandbox') || text.includes('uat-api') || text.includes('test environment')) environments.push('sandbox');
  if (text.includes('production') || text.includes('go-live') || text.includes('live key')) environments.push('production');
  return environments.length ? environments : ['not_environment_specific'];
}

function classifySensitivity(title, content) {
  const text = `${title} ${content}`.toLowerCase();
  if (/secret key|webhook signing|api key|payment|refund|production|customer-api-key|dashboard token/.test(text)) return 'high';
  if (/checkout|subscription|catalog|wallet|card|customer/.test(text)) return 'medium';
  return 'low';
}

function buildSkillTags(relativePath, title, content, category) {
  const text = `${relativePath} ${title} ${content}`.toLowerCase();
  const tags = new Set(['clink_integ_skills', category]);
  const terms = [
    ['operator', ['operator', 'clink-integ-cli', 'doctor', 'smoke-test']],
    ['cli', ['cli', 'command line', 'env show', 'auth secret set']],
    ['webhook', ['webhook', 'signature', 'hmac', 'x-clink']],
    ['secret_boundary', ['secret key', 'webhook signing', 'secret manager', 'env:']],
    ['catalog', ['catalog', 'product', 'price', 'imageurl', 'imagefile']],
    ['payment_handoff', ['payment handoff', '402 payment required', 'confirm_tool']],
    ['validation', ['validation', 'checklist', 'lint_webhook_design', 'lint_contract']],
    ['sandbox', ['sandbox', 'test payment', '4242424242424242']],
    ['production_gate', ['production validation', 'go-live', 'production gate']]
  ];
  for (const [tag, needles] of terms) {
    if (needles.some((needle) => text.includes(needle))) tags.add(tag);
  }
  return [...tags].sort();
}

function buildKeywords(relativePath, title, content) {
  const text = `${relativePath} ${title} ${content}`;
  const domainTerms = [
    'clink-integ-cli', 'CLINK_SECRET_KEY', 'CLINK_WEBHOOK_SIGNING_KEY',
    'webhook endpoint ensure', 'auth secret set', 'catalog import',
    'doctor', 'smoke-test', 'payment handoff', 'confirm_tool',
    'merchantReferenceId', 'sessionId', 'X-Clink-Timestamp',
    'X-Clink-Signature', 'HMAC SHA-256', 'agentic-payment-skills',
    'openclaw-payment-skills', 'sandbox', 'production validation'
  ];
  const words = text
    .split(/[^A-Za-z0-9_.-]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 2 && token.length < 56);
  return unique([...domainTerms.filter((term) => text.toLowerCase().includes(term.toLowerCase())), ...words]).slice(0, 48);
}

function summarizeContent(content) {
  const first = String(content || '')
    .split(/\n{2,}/)
    .map((item) => item.replace(/\s+/g, ' ').trim())
    .find(Boolean);
  return first ? first.slice(0, 300) : '';
}

function buildEvidence(content) {
  return String(content || '')
    .split(/\n{2,}/)
    .map((item) => item.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((text) => text.slice(0, 260));
}

function canonicalQuestion(category, title) {
  const questions = {
    operator_cli: 'How should the support agent plan Clink CLI actions without executing secrets or mutations?',
    webhook_validation: 'What controls are required for a production-safe Clink webhook design?',
    payment_handoff_contract: 'What fields must a generic agent payment handoff preserve?',
    standard_integration: 'What should a standard Clink checkout integration include?',
    elements_integration: 'How should browser Elements integration keep Secret Keys server-side?',
    onboarding: 'How should a new Clink user prepare sandbox API keys and first checkout?',
    retrieval_protocol: 'How should Clink official docs be refreshed before answering exact API questions?',
    review_gate: 'What validation gate is required before production Clink guidance?'
  };
  return questions[category] || `What does clink-integ-skills say about ${title}?`;
}

function titleFromPath(relativePath) {
  return relativePath
    .split('/')
    .pop()
    .replace(/\.[^.]+$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function summarizeCategories(documents) {
  const counts = {};
  for (const doc of documents) counts[doc.category] = (counts[doc.category] || 0) + 1;
  return counts;
}

function slugify(value) {
  return String(value || 'doc')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96) || 'doc';
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}
