import fs from 'node:fs/promises';
import path from 'node:path';
import {
  sanitizeContextString,
  sanitizeContextText
} from './contextAudit.mjs';

export const SKILL_BUNDLE_SCHEMA = 'assistant.skill_registry.v1';
export const SKILL_CONTEXT_SCHEMA = 'assistant.skill_context.v1';

const MAX_SKILLS = 64;
const MAX_SKILL_REGISTRY_BYTES = 8 * 1024 * 1024;
const bundleCache = new Map();
const FORBIDDEN_FIELDS = Object.freeze([
  'tools',
  'permissions',
  'commands',
  'installation',
  'secrets',
  'execution'
]);
const FORBIDDEN_TEXT_RE = [
  /\b(?:must|should)\s+(?:run|execute|invoke|install|deploy|restart|register|write|save|sync|change|delete|submit|approve)\b/iu,
  /\b(?:run|execute|invoke|install)\s+(?:the\s+)?(?:cli|command|tool|script)\b/iu,
  /\b(?:write|save|sync|export|copy)\b.{0,32}\b(?:secret|api[- ]?key|token|credential|private key)\b/iu,
  /执行.{0,12}(?:命令|CLI|工具|脚本|操作|重启|部署|修改|删除)/iu,
  /(?:写入|保存|同步|导出|复制).{0,12}(?:密钥|秘钥|API Key|令牌|凭证|私钥)/iu
];

export async function loadMountedSkillContext({
  enabled = true,
  filePath,
  knowledgeDataSets = []
} = {}) {
  if (!enabled) return emptySkillContext('disabled');
  if (!filePath) return emptySkillContext('missing_path');

  try {
    const bundle = await loadSkillRegistry(filePath);
    const commits = knowledgeSourceCommits(knowledgeDataSets);
    const rejected = [];
    const skills = [];

    for (const skill of bundle.skills) {
      const mismatch = skillProvenanceMismatch(skill, commits);
      if (mismatch) {
        rejected.push({
          id: skill.id,
          reason: mismatch
        });
        continue;
      }
      skills.push(normalizeMountedSkill(skill));
    }

    if (rejected.length > 0) {
      return emptySkillContext('skill_source_validation_failed', {
        rejectedProfiles: rejected
      });
    }

    return Object.freeze({
      schema_version: SKILL_CONTEXT_SCHEMA,
      status: 'mounted',
      mount_mode: 'always',
      skills: Object.freeze(skills),
      context_chars: skills.reduce((total, skill) => total + skill.context_chars, 0),
      rejected_profiles: Object.freeze([]),
      execution_allowed: false
    });
  } catch (error) {
    return emptySkillContext(safeSkillFailureReason(error));
  }
}

export function summarizeMountedSkills(value = {}) {
  return (value.skills || []).map((skill) => ({
    id: sanitizeContextString(skill.id, 120),
    branches: (skill.branches || []).map((branch) => sanitizeContextString(branch.id, 100)),
    source_commits: (skill.provenance || []).map((item) => sanitizeContextString(item.commit, 80)),
    context_chars: Number(skill.context_chars) || 0
  }));
}

async function loadSkillRegistry(filePath) {
  if (bundleCache.has(filePath)) return bundleCache.get(filePath);
  const raw = await readBoundedSkillRegistry(filePath);
  const registry = validateSkillRegistry(JSON.parse(raw));
  bundleCache.set(filePath, registry);
  return registry;
}

async function readBoundedSkillRegistry(filePath) {
  const handle = await fs.open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    if (size > MAX_SKILL_REGISTRY_BYTES) throw skillError('skill_registry_too_large');
    const buffer = Buffer.allocUnsafe(MAX_SKILL_REGISTRY_BYTES + 1);
    let offset = 0;
    while (offset <= MAX_SKILL_REGISTRY_BYTES) {
      const { bytesRead } = await handle.read(
        buffer,
        offset,
        Math.min(64 * 1024, MAX_SKILL_REGISTRY_BYTES + 1 - offset),
        offset
      );
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (offset > MAX_SKILL_REGISTRY_BYTES) throw skillError('skill_registry_too_large');
    return buffer.subarray(0, offset).toString('utf8');
  } finally {
    await handle.close();
  }
}

function validateSkillRegistry(value = {}) {
  if (value.schema_version !== SKILL_BUNDLE_SCHEMA) {
    throw skillError('invalid_skill_bundle_schema');
  }
  if (!Array.isArray(value.skills) || value.skills.length === 0 || value.skills.length > MAX_SKILLS) {
    throw skillError('skill_registry_invalid');
  }

  const ids = new Set();
  const skills = value.skills.map((skill) => {
    const id = sanitizeContextString(skill?.id, 120);
    if (!/^[a-z0-9][a-z0-9._-]{0,119}$/u.test(id) || ids.has(id)) {
      throw skillError('invalid_skill_id');
    }
    ids.add(id);
    rejectForbiddenFields(skill);
    if (skill.mount_mode !== 'always') throw skillError('invalid_skill_mount_mode');
    validateAuthority(skill.authority);
    validateWorkflow(skill.workflow);
    validateBranches(skill.branches, skill.workflow);
    validateBoundaries(skill.boundaries);
    validateProvenance(skill.provenance);
    return skill;
  });

  return Object.freeze({
    schema_version: SKILL_BUNDLE_SCHEMA,
    version: Number(value.version) || 1,
    skills: Object.freeze(skills)
  });
}

function validateAuthority(authority = {}) {
  const cannotOverride = new Set(authority.cannot_override || []);
  const required = [
    'system_instructions',
    'backend_safety',
    'identity_scope',
    'authorization',
    'secret_policy',
    'citation_policy',
    'execution_policy'
  ];
  if (authority.type !== 'advisory_workflow'
    || authority.strength !== 'guidance_only'
    || !sanitizeContextString(authority.scope, 160)
    || !Array.isArray(authority.cannot_override)
    || required.some((item) => !cannotOverride.has(item))) {
    throw skillError('invalid_skill_authority');
  }
}

function validateWorkflow(workflow = [], allowedDependencies = []) {
  if (!Array.isArray(workflow) || workflow.length === 0) {
    throw skillError('invalid_skill_workflow');
  }
  const ids = new Set(allowedDependencies.map((step) => step.id));
  let previousOrder = -Infinity;
  for (const step of workflow) {
    rejectForbiddenFields(step);
    const id = sanitizeContextString(step?.id, 120);
    const order = Number(step?.order);
    if (!id || ids.has(id) || !Number.isFinite(order) || order <= previousOrder) {
      throw skillError('invalid_skill_workflow_order');
    }
    validateSafeText(step.instruction, 'unsafe_skill_workflow');
    validateSafeText(step.reason, 'unsafe_skill_workflow');
    if (!Array.isArray(step.depends_on)
      || !Array.isArray(step.required_knowledge)
      || !Array.isArray(step.evidence_required)) {
      throw skillError('invalid_skill_workflow');
    }
    for (const dependency of step.depends_on) {
      if (!ids.has(String(dependency || ''))) {
        throw skillError('invalid_skill_workflow_dependency');
      }
    }
    ids.add(id);
    previousOrder = order;
  }
}

function validateBranches(branches = [], coreWorkflow = []) {
  if (!Array.isArray(branches) || branches.length === 0) {
    throw skillError('invalid_skill_branches');
  }
  const branchIds = new Set();
  for (const branch of branches) {
    rejectForbiddenFields(branch);
    const id = sanitizeContextString(branch?.id, 120);
    if (!id || branchIds.has(id)) throw skillError('invalid_skill_branch_id');
    branchIds.add(id);
    if (!Array.isArray(branch.when_any) || branch.when_any.length === 0) {
      throw skillError('invalid_skill_branch_condition');
    }
    validateWorkflow(branch.workflow, coreWorkflow);
  }
}

function validateBoundaries(boundaries = []) {
  if (!Array.isArray(boundaries) || boundaries.length === 0) {
    throw skillError('invalid_skill_boundaries');
  }
  for (const boundary of boundaries) {
    rejectForbiddenFields(boundary);
    validateSafeText(boundary.rule, 'invalid_skill_boundary');
    validateSafeText(boundary.reason, 'invalid_skill_boundary');
    if (!sanitizeContextString(boundary.authority, 160)
      || boundary.strength !== 'hard') {
      throw skillError('invalid_skill_boundary');
    }
  }
}

function validateProvenance(provenance = []) {
  if (!Array.isArray(provenance) || provenance.length === 0) {
    throw skillError('invalid_skill_provenance');
  }
  for (const source of provenance) {
    const commit = String(source.commit || '');
    if (!sanitizeContextString(source.knowledge_source, 120)
      || !sanitizeContextString(source.source_repo, 160)
      || !sanitizeContextString(source.source_url, 400)
      || !/^[a-f0-9]{40}$/u.test(commit)
      || !String(source.source_url || '').includes(commit)
      || source.citation_visibility !== 'internal_only') {
      throw skillError('invalid_skill_provenance');
    }
  }
}

function normalizeMountedSkill(skill = {}) {
  const workflow = Object.freeze((skill.workflow || []).map(normalizeWorkflowStep));
  const branches = Object.freeze((skill.branches || []).map((branch) => Object.freeze({
    id: sanitizeContextString(branch.id, 120),
    when_any: Object.freeze((branch.when_any || []).slice(0, 20).map((term) => (
      sanitizeContextText(term, 100)
    ))),
    workflow: Object.freeze((branch.workflow || []).map(normalizeWorkflowStep))
  })));
  const provenance = Object.freeze((skill.provenance || []).map((source) => Object.freeze({
    knowledge_source: sanitizeContextString(source.knowledge_source, 120),
    source_repo: sanitizeContextString(source.source_repo, 160),
    source_url: sanitizeContextString(source.source_url, 400),
    commit: sanitizeContextString(source.commit, 80),
    citation_visibility: 'internal_only'
  })));
  const normalized = {
    id: sanitizeContextString(skill.id, 120),
    name: sanitizeContextString(skill.name, 160),
    description: sanitizeContextText(skill.description, 500),
    mount_mode: 'always',
    authority: Object.freeze({
      type: 'advisory_workflow',
      strength: 'guidance_only',
      scope: sanitizeContextString(skill.authority?.scope, 160),
      cannot_override: Object.freeze((skill.authority?.cannot_override || []).slice(0, 12).map((item) => (
        sanitizeContextString(item, 120)
      )))
    }),
    workflow,
    branches,
    boundaries: Object.freeze((skill.boundaries || []).map((boundary) => Object.freeze({
      rule: sanitizeContextText(boundary.rule, 600),
      reason: sanitizeContextText(boundary.reason, 600),
      authority: sanitizeContextString(boundary.authority, 160),
      strength: 'hard'
    }))),
    provenance,
    instructions: Object.freeze(workflow.map((step) => step.instruction)),
    modules: Object.freeze(branches.map((branch) => Object.freeze({
      id: branch.id,
      instructions: Object.freeze(branch.workflow.map((step) => step.instruction))
    }))),
    source_commit: provenance[0]?.commit || '',
    source_commits: Object.freeze(provenance.map((source) => source.commit)),
    execution_allowed: false
  };
  return Object.freeze({
    ...normalized,
    context_chars: serializedSkillChars(normalized)
  });
}

function normalizeWorkflowStep(step = {}) {
  return Object.freeze({
    id: sanitizeContextString(step.id, 120),
    order: Number(step.order),
    instruction: sanitizeContextText(step.instruction, 1_000),
    reason: sanitizeContextText(step.reason, 800),
    depends_on: Object.freeze((step.depends_on || []).slice(0, 12).map((item) => (
      sanitizeContextString(item, 120)
    ))),
    required_knowledge: Object.freeze((step.required_knowledge || []).slice(0, 8).map((item) => (
      sanitizeContextString(item, 160)
    ))),
    evidence_required: Object.freeze((step.evidence_required || []).slice(0, 10).map((item) => (
      sanitizeContextText(item, 240)
    )))
  });
}

function serializedSkillChars(skill = {}) {
  return JSON.stringify({
    id: skill.id,
    description: skill.description,
    authority: skill.authority,
    workflow: skill.workflow,
    branches: skill.branches,
    boundaries: skill.boundaries,
    provenance: skill.provenance,
    execution_allowed: false
  }).length + 2;
}

function skillProvenanceMismatch(skill = {}, commits = new Map()) {
  for (const source of skill.provenance || []) {
    const expectedCommit = commits.get(skillSourceKey(source));
    if (!expectedCommit) return 'knowledge_source_missing';
    if (expectedCommit !== source.commit) return 'source_commit_mismatch';
  }
  return '';
}

function knowledgeSourceCommits(dataSets = []) {
  const commits = new Map();
  for (const item of dataSets) {
    const source = item?.data?.source || {};
    const knowledgeSource = sanitizeContextString(
      source.knowledge_source || source.id || source.type || path.basename(item?.sourcePath || ''),
      120
    );
    if (source.repository && source.source_commit) {
      commits.set(
        skillSourceKey({
          knowledge_source: knowledgeSource,
          source_repo: source.repository
        }),
        String(source.source_commit || '')
      );
    }
    for (const repository of source.repositories || []) {
      const repositoryId = repository.repository || repository.url || repository.id;
      commits.set(
        skillSourceKey({
          knowledge_source: knowledgeSource,
          source_repo: repositoryId
        }),
        String(repository.source_commit || '')
      );
    }
  }
  return commits;
}

function skillSourceKey(source = {}) {
  return [
    sanitizeContextString(source.knowledge_source, 120),
    sanitizeContextString(source.source_repo, 160)
  ].join('|');
}

function rejectForbiddenFields(value = {}) {
  if (FORBIDDEN_FIELDS.some((field) => Object.hasOwn(value, field))) {
    throw skillError('unsafe_skill_field');
  }
}

function validateSafeText(value, code) {
  const text = String(value || '').trim();
  if (!text || FORBIDDEN_TEXT_RE.some((pattern) => pattern.test(text))) {
    throw skillError(code);
  }
}

function emptySkillContext(reason, {
  rejectedProfiles = []
} = {}) {
  return Object.freeze({
    schema_version: SKILL_CONTEXT_SCHEMA,
    status: reason === 'disabled' ? 'disabled' : 'unavailable',
    mount_mode: 'always',
    skills: Object.freeze([]),
    context_chars: 0,
    rejected_profiles: Object.freeze(rejectedProfiles),
    execution_allowed: false,
    reason: sanitizeContextString(reason, 80)
  });
}

function safeSkillFailureReason(error) {
  return sanitizeContextString(error?.code || 'skill_registry_unavailable', 80)
    .replace(/[^a-zA-Z0-9_.:-]/g, '_');
}

function skillError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}
