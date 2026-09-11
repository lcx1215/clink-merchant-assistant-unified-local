#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeKnowledgeBundle } from '../services/gateway/src/agent/knowledgeChunks.mjs';

const packageRoot = path.resolve(import.meta.dirname, '..');
const defaultOutput = path.join(packageRoot, 'knowledge/clink-payment-skills.json');
const args = parseArgs(process.argv.slice(2));
const ingestedAt = new Date().toISOString();

const sources = [
  {
    id: 'openclaw_payment_skills',
    source: 'openclaw-payment-skills',
    url: 'https://github.com/clinkbillcom/openclaw-payment-skills',
    root: path.resolve(args.openclaw || args.inputOpenclaw || ''),
    files: [
      'README.md',
      'README-zh.md',
      'SKILL.md',
      'docs/merchant-integration-zh.md',
      'docs/merchant-skill-payment-integration-v1.0.1.md',
      'docs/merchant-skill-payment-integration-v1.0.1-en.md'
    ]
  },
  {
    id: 'agentic_payment_skills',
    source: 'agentic-payment-skills',
    url: 'https://github.com/clinkbillcom/agentic-payment-skills',
    root: path.resolve(args.agentic || args.inputAgentic || ''),
    files: [
      'README.md',
      'README.zh.md',
      'SKILL.md'
    ]
  }
];

const outputPath = path.resolve(args.output || defaultOutput);
const activeSources = sources.filter((source) => source.root && source.root !== process.cwd());
if (activeSources.length === 0) {
  throw new Error('missing_input: pass --openclaw <openclaw-payment-skills> and/or --agentic <agentic-payment-skills>');
}

const documents = [];
const sourceMetadata = [];
for (const source of activeSources) {
  const sourceCommit = await readGitCommit(source.root);
  const sourceShort = sourceCommit ? sourceCommit.slice(0, 7) : '';
  const ingestedFiles = [];
  for (const relativePath of source.files) {
    const absolutePath = path.join(source.root, relativePath);
    let raw = '';
    try {
      raw = await fs.readFile(absolutePath, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') continue;
      throw error;
    }
    ingestedFiles.push(relativePath);
    for (const section of splitMarkdownSections(raw)) {
      const content = cleanContent(section.content);
      if (!content) continue;
      const category = classifyCategory(source.id, relativePath, section.title, content);
      documents.push({
        id: `${source.id}-${slugify(relativePath)}-${slugify(section.title)}`,
        title: section.title === path.basename(relativePath) ? titleFromPath(relativePath) : section.title,
        category,
        tags: buildTags(source.id, relativePath, section.title, content, category),
        keywords: buildKeywords(source.id, relativePath, section.title, content),
        url: `${source.url}/blob/main/${relativePath}`,
        source: 'clink_payment_skills',
        source_kind: 'public-skill-reference',
        source_repo: source.source,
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
  sourceMetadata.push({
    id: source.id,
    repository: source.url,
    source_commit: sourceCommit || null,
    source_ref: sourceShort || null,
    files: ingestedFiles
  });
}

const bundle = normalizeKnowledgeBundle({
  version: 1,
  source: {
    type: 'clink_payment_skills_public_repos',
    repositories: sourceMetadata,
    ingested_at: ingestedAt,
    note: 'Owned knowledge derived from public payment skill documentation. Runtime code, vendor bundles, hooks, cards, and scripts are not copied into product runtime and are not executed by this package.'
  },
  boundary: {
    default_runtime_execution: 'blocked',
    allowed_default_use: ['docs-guidance', 'support-answer-grounding', 'integration-design-guidance', 'safe-routing-boundaries'],
    forbidden_default_use: ['raw-secret-storage', 'CLI-execution', 'wallet-initialization', 'payment-execution', 'refund-execution', 'risk-rule-mutation', 'webhook-registration', 'production-go-live-approval']
  },
  index: {
    repositories: sourceMetadata.length,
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
  output: outputPath,
  documents: bundle.documents.length,
  repositories: sourceMetadata
}, null, 2));

function parseArgs(argv) {
  const parsed = {};
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (!item.startsWith('--')) continue;
    const key = item.slice(2).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
    parsed[key] = argv[index + 1] && !argv[index + 1].startsWith('--')
      ? argv[++index]
      : true;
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
  let current = { title: '', body: [] };
  for (const line of lines) {
    const heading = line.match(/^(#{1,3})\s+(.+?)\s*$/);
    if (heading) {
      if (current.title || current.body.join('').trim()) sections.push(current);
      current = { title: heading[2].trim(), body: [] };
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

function classifyCategory(sourceId, relativePath, title, content) {
  const text = `${sourceId} ${relativePath} ${title} ${content}`.toLowerCase();
  const tests = [
    ['async_payment_completion', ['async completion', 'webhookavailable', 'wait_for_webhook', 'direct_send_poll_required', 'events poll', '3ds']],
    ['agentic_cli_payment', ['clink-cli', 'vic agentic authorization', 'purchase-instruction', 'passkey', 'visa readiness']],
    ['payment_skill_user_flow', ['wallet setup', 'payment method binding', 'bind my payment method', '初始化支付钱包', '绑定支付方式']],
    ['refund_flow', ['refund request', 'refund status', '退款申请', '退款单', 'agent_refund']],
    ['risk_rules', ['risk rules', 'risk-rule', '风控规则', 'daily limit', 'cooldown']],
    ['merchant_payment_integration', ['merchant skill', 'merchant_integration', 'confirm_tool', 'pre_check_account', 'clink_pay', '402']],
    ['notification_routing', ['channel', 'target_id', 'target_type', 'feishu', 'telegram']]
  ];
  return tests.find(([, terms]) => terms.some((term) => text.includes(term)))?.[0] || 'payment_skill_guidance';
}

function classifyEnvironment(content) {
  const text = String(content || '').toLowerCase();
  const environments = [];
  if (text.includes('sandbox') || text.includes('test')) environments.push('sandbox');
  if (text.includes('production') || text.includes('go-live') || text.includes('live')) environments.push('production');
  return environments.length ? environments : ['not_environment_specific'];
}

function classifySensitivity(title, content) {
  const text = `${title} ${content}`.toLowerCase();
  if (/secret|api key|customer-api-key|payment execution|pay|refund|wallet init|card|production|passkey/.test(text)) return 'high';
  if (/webhook|session|merchant|risk|payment method|wallet|order/.test(text)) return 'medium';
  return 'low';
}

function buildTags(sourceId, relativePath, title, content, category) {
  const text = `${sourceId} ${relativePath} ${title} ${content}`.toLowerCase();
  const tags = new Set(['clink_payment_skills', sourceId, category]);
  const terms = [
    ['openclaw', ['openclaw']],
    ['agentic', ['claude code', 'agentic', 'vic']],
    ['wallet', ['wallet', '钱包']],
    ['payment_method', ['payment method', 'binding', 'card', '绑卡', '支付方式']],
    ['payment_execution', ['clink_pay', 'execute a payment', 'pay ', '支付执行']],
    ['refund', ['refund', '退款']],
    ['risk_rule', ['risk rule', '风控']],
    ['merchant_handoff', ['merchant_integration', 'confirm_tool', 'payment_handoff']],
    ['async_completion', ['webhook', 'events poll', '3ds', 'wait_for_webhook']],
    ['secret_boundary', ['secret', 'api key', 'customer-api-key', 'token']]
  ];
  for (const [tag, needles] of terms) {
    if (needles.some((needle) => text.includes(needle))) tags.add(tag);
  }
  return [...tags].sort();
}

function buildKeywords(sourceId, relativePath, title, content) {
  const text = `${sourceId} ${relativePath} ${title} ${content}`;
  const domainTerms = [
    'openclaw-payment-skills', 'agentic-payment-skills', 'clink-payment-skill',
    'initialize_wallet', 'get_wallet_status', 'get_binding_link',
    'get_payment_method_setup_link', 'clink_pay', 'clink_refund',
    'get_refund_status', 'pre_check_account', 'merchant_integration',
    'confirm_tool', 'confirm_args', 'payment_handoff', 'sessionId',
    'DIRECT_SEND', 'DIRECT_SEND_POLL_REQUIRED', 'WAIT_FOR_WEBHOOK',
    '3DS', 'risk rules', 'clink-cli', 'VIC', 'Passkey'
  ];
  const words = text
    .split(/[^A-Za-z0-9_.-]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 2 && token.length < 56);
  return unique([...domainTerms.filter((term) => text.toLowerCase().includes(term.toLowerCase())), ...words]).slice(0, 60);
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
    agentic_cli_payment: 'What does the agentic Clink payment skill say about safe CLI payment operations?',
    payment_skill_user_flow: 'What can OpenClaw users ask the Clink payment skill to do?',
    refund_flow: 'How should the support agent explain Clink payment-skill refund flows?',
    risk_rules: 'How should the support agent explain Clink payment-skill risk rules?',
    merchant_payment_integration: 'How should merchant skills integrate with Clink payment skills?',
    async_payment_completion: 'How should async payment completion be handled without guessing?',
    notification_routing: 'How should payment skill notifications preserve channel and target routing?'
  };
  return questions[category] || `What do Clink payment skills say about ${title}?`;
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
