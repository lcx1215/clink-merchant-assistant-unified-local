import fs from 'node:fs/promises';
import path from 'node:path';
import {
  sanitizeKnowledgeText,
  sanitizeContextString,
  sanitizeContextText,
  sanitizePageContextText
} from './contextAudit.mjs';
import {
  hashText,
  KNOWLEDGE_CHUNK_OVERLAP,
  normalizeKnowledgeBundle
} from './knowledgeChunks.mjs';
import { normalizePublicDocumentationUrl } from './publicSources.mjs';
import { isCustomerVisibleKnowledge } from './knowledgeVisibility.mjs';
import { canReadIdentityScopedRecord } from '../security/identityScope.mjs';
import { loadMountedSkillContext } from './skills.mjs';

const bundleCache = new Map();
const indexCache = new Map();
const fullContextCache = new Map();
const MAX_KNOWLEDGE_FILE_BYTES = 8 * 1024 * 1024;
const MAX_KNOWLEDGE_TOTAL_BYTES = 32 * 1024 * 1024;
const KNOWLEDGE_READ_CHUNK_BYTES = 64 * 1024;
const KNOWLEDGE_MOUNTS = Object.freeze({
  'support-knowledge': {
    uri: 'knowledge://support-knowledge',
    file: 'support-knowledge.example.json',
    role: 'customer_support_knowledge'
  }
});
const FIELD_WEIGHTS = Object.freeze({
  operation: 5,
  title: 5,
  heading: 4,
  aliases: 3,
  summary: 2,
  content: 1
});
const QUERY_STOP_WORDS = new Set([
  'the', 'and', 'are', 'you', 'your', 'who', 'what', 'why', 'how',
  'this', 'that', 'with', 'from', 'into', 'about', 'please', 'can',
  'could', 'would', 'should', 'does', 'did', 'have', 'has',
  '是什么', '是什', '什么',
  '怎么用', '怎么', '么用',
  '如何', '为什么', '为何', '是否', '多少'
]);
const GENERIC_API_TERMS = new Set([
  'api', 'endpoint', '接口', '字段', '参数', 'request', 'response',
  'create', '创建', 'get', 'post', 'put', 'patch', 'delete'
]);

export async function loadKnowledge(filePath) {
  return (await loadKnowledgeWithinLimit(filePath, MAX_KNOWLEDGE_FILE_BYTES)).data;
}

export async function warmKnowledge({
  paths = [],
  skillsEnabled = true,
  skillProfilesPath = '',
  fullKnowledgeEnabled = true
} = {}) {
  const started = Date.now();
  const configuredPaths = paths.filter(Boolean);
  if (configuredPaths.length === 0) {
    throw knowledgeWarmupError('knowledge_paths_missing');
  }
  const dataSets = await loadKnowledgeSources(configuredPaths);
  if (dataSets.length !== configuredPaths.length) {
    throw knowledgeWarmupError('knowledge_source_missing');
  }
  const index = knowledgeIndexFor(dataSets, {});
  const skillContext = await loadMountedSkillContext({
    enabled: skillsEnabled,
    filePath: skillProfilesPath,
    knowledgeDataSets: dataSets,
    message: '',
    pageContext: {}
  });
  if (skillsEnabled && skillContext.status !== 'mounted') {
    throw knowledgeWarmupError(
      ['ENOENT', 'EACCES'].includes(skillContext.reason)
        ? 'skill_registry_unavailable'
        : (skillContext.reason || 'skill_registry_unavailable')
    );
  }
  const fullKnowledgeContext = fullKnowledgeEnabled
    ? buildFullKnowledgeContextFromDataSets(dataSets, {
        requesterScope: {}
      })
    : emptyFullKnowledgeContext('disabled');
  if (fullKnowledgeEnabled && fullKnowledgeContext.document_count === 0) {
    throw knowledgeWarmupError('full_knowledge_context_empty');
  }

  return Object.freeze({
    ok: true,
    schema_version: 'assistant.knowledge_warmup.v1',
    source_count: dataSets.length,
    indexed_document_count: index.documents.length,
    full_knowledge_document_count: fullKnowledgeContext.document_count,
    full_knowledge_context_chars: fullKnowledgeContext.context_chars,
    mounted_skill_count: skillContext.skills?.length || 0,
    latency_ms: Date.now() - started
  });
}

export async function retrieveKnowledge({
  message,
  path: singlePath,
  paths,
  pageContext = {},
  conversation,
  conversation_memory,
  conversationMemory,
  identity_scope,
  identityScope,
  auth_context,
  authContext,
  documents,
  source,
  limit = 6,
  selectionLimit = 6,
  selectionMaxChars = 6_000,
  skillsEnabled = true,
  skillProfilesPath = '',
  fullKnowledgeEnabled = true
}) {
  const inlineDataSets = Array.isArray(documents)
    ? [{
        sourcePath: source || 'inline_knowledge',
        data: normalizeKnowledgeBundle({ documents }, {
          sourcePath: source || 'inline_knowledge'
        }),
        inline: true
      }]
    : [];
  const dataSets = [
    ...inlineDataSets,
    ...await loadKnowledgeSources(paths || [singlePath].filter(Boolean))
  ];
  const skillContext = await loadMountedSkillContext({
    enabled: skillsEnabled,
    filePath: skillProfilesPath,
    knowledgeDataSets: dataSets,
    message,
    pageContext
  });
  const requesterScope = identity_scope || identityScope || auth_context || authContext || {};
  const fullKnowledgeContext = fullKnowledgeEnabled
    ? buildFullKnowledgeContextFromDataSets(dataSets, {
        requesterScope
      })
    : emptyFullKnowledgeContext('disabled');
  const messageText = sanitizeContextText(message, 2_000).toLowerCase();
  const pageText = [
    sanitizePageContextText(pageContext.url, 400),
    sanitizePageContextText(pageContext.title, 300),
    sanitizePageContextText(pageContext.product_area, 200),
    sanitizePageContextText(pageContext.visible_section, 300),
    sanitizePageContextText(pageContext.visible_text, 1_600)
  ].join(' ').toLowerCase();
  const retrievalEvidenceText = `${messageText} ${pageText}`;
  const historyText = recentConversationText(
    conversation_memory || conversationMemory || conversation
  );
  const queryTerms = weightedQueryTerms({
    messageText,
    pageText,
    historyText
  });
  const messageTokens = new Set(tokenizeQueryText(messageText));
  const exactApiPaths = extractApiPaths(retrievalEvidenceText);
  const exactMethods = extractHttpMethods(retrievalEvidenceText);
  const exactDocUrls = extractDocUrls(retrievalEvidenceText);
  const apiQuestion = isApiStructureQuestion(messageText);
  const index = knowledgeIndexFor(dataSets, requesterScope);
  const scored = [];

  for (const indexed of index.documents) {
    const doc = indexed.document;
    let score = bm25fScore(index, indexed, queryTerms);
    const pathValue = String(doc.path || '').toLowerCase();
    const methodValue = String(doc.method || '').toUpperCase();
    const urlValue = canonicalDocMatchUrl(doc.url);
    const exactPath = pathValue && exactApiPaths.includes(pathValue);
    const exactMethod = exactMethods.length === 0 || exactMethods.includes(methodValue);
    const exactDocUrl = urlValue && exactDocUrls.includes(urlValue);
    const exactOperationMatch = Boolean(
      (exactPath && exactMethod)
      || (exactDocUrl && doc.source_kind === 'openapi')
    );
    const messageOverlap = tokenOverlap(messageTokens, indexed.allTerms, {
      ignored: GENERIC_API_TERMS
    });
    const messageCoverage = tokenCoverage(messageTokens, indexed.allTerms, {
      ignored: GENERIC_API_TERMS
    });
    const questionVariantMatch = normalizedPhraseMatch(messageText, doc.question_variants);
    const questionVariantScore = questionVariantSimilarity(
      messageText,
      doc.question_variants
    );
    const searchConcept = searchConceptMatch(messageText, doc.search_concepts);
    const titleMatch = strongTitleMatch(
      messageText,
      [doc.title, doc.canonical_question]
    );
    const sourceBonus = sourceMentionBonus(messageText, doc);
    const strongMessageMatch = Boolean(
      exactPath
      || exactDocUrl
      || questionVariantMatch
      || titleMatch
      || searchConcept
      || sourceBonus > 0
    );
    const messageGrounded = Boolean(
      exactPath
      || exactDocUrl
      || messageOverlap > 0
      || questionVariantMatch
      || questionVariantScore > 0
      || titleMatch
      || searchConcept
      || sourceBonus > 0
    );
    const strongOpenApiMatch = doc.source_kind !== 'openapi'
      || exactOperationMatch
      || strongSemanticOpenApiMatch({
        messageText,
        doc,
        messageOverlap
      });

    if (exactPath && exactMethod) score += 1_000;
    if (exactDocUrl) score += 800;
    if (exactPath && !exactMethod) score += 400;
    score += rootDocumentBonus(messageText, doc);
    if (questionVariantMatch) score += 120;
    score += questionVariantScore * 80;
    if (titleMatch) score += 90;
    score += sourceBonus;
    score += messageCoverage * 50;
    if (
      apiQuestion
      && doc.source_kind === 'openapi'
      && !exactOperationMatch
      && strongOpenApiMatch
    ) {
      score += 50;
    }
    if (apiQuestion && doc.source_kind === 'openapi' && !strongOpenApiMatch) score = 0;
    score *= informationQualityFactor(doc);
    if (score > 0) score += sourceAuthorityBonus(doc, { apiQuestion });

    if (score > 0) {
      scored.push({
        ...doc,
        sourcePath: indexed.sourcePath,
        score,
        exact_api_match: exactOperationMatch,
        message_grounded: messageGrounded,
        strong_message_match: strongMessageMatch
      });
    }
  }

  const candidates = selectCandidatePool(
    scored.sort(compareRankedDocuments),
    {
      limit: 40,
      perSource: 2
    }
  );
  const orderedCandidates = orderCandidatesForPacking(candidates, {
    apiQuestion,
    requestedSection: requestedApiSection(messageText)
  });
  const sourceBalancedCandidates = pairComplementaryEvidence(orderedCandidates, {
    exactApiOperationFound: orderedCandidates.some((doc) => (
      doc.source_kind === 'openapi' && doc.exact_api_match
    ))
  });
  const expandedCandidates = expandAdjacentKnowledgeCandidates(
    sourceBalancedCandidates,
    index.documents
  );
  const packed = packKnowledgeContext(expandedCandidates, {
    limit: Math.min(
      Math.max(1, Number(limit) || 6),
      Math.max(1, Number(selectionLimit) || 6)
    ),
    maxChars: Math.max(1, Number(selectionMaxChars) || 6_000)
  });
  const adjacentCount = packed.documents.filter((doc) => doc.adjacent_to).length;
  const complementaryEvidenceCount = packed.documents.filter(
    (doc) => doc.complementary_evidence_to
  ).length;
  const messageGroundedCount = packed.documents.filter(
    (doc) => doc.message_grounded
  ).length;
  const strongMessageGroundedCount = packed.documents.filter(
    (doc) => doc.strong_message_match
  ).length;
  const selected = packed.documents.map(({
    score,
    sourcePath,
    exact_api_match,
    message_grounded,
    strong_message_match,
    adjacent_to,
    complementary_evidence_to,
    ...doc
  }) => ({
    ...doc,
    source: doc.source || portableSource(sourcePath),
    retrieval_score: Number(score.toFixed(4)),
    exact_api_match
  }));

  Object.defineProperty(selected, 'retrieval_meta', {
    enumerable: false,
    configurable: false,
    writable: false,
    value: Object.freeze({
      schema_version: 'assistant.knowledge_retrieval.v2',
      candidate_count: candidates.length,
      selected_count: selected.length,
      selected_ids: selected.map((doc) => doc.id),
      context_chars: packed.contextChars,
      deduplicated_count: packed.deduplicatedCount,
      adjacent_count: adjacentCount,
      complementary_evidence_count: complementaryEvidenceCount,
      message_grounded_count: messageGroundedCount,
      message_grounded: messageGroundedCount > 0,
      strong_message_grounded_count: strongMessageGroundedCount,
      strong_message_grounded: strongMessageGroundedCount > 0,
      api_operation_query: apiQuestion,
      exact_api_operation_found: selected.some((doc) => doc.source_kind === 'openapi' && doc.exact_api_match),
      api_operation_found: selected.some((doc) => doc.source_kind === 'openapi')
    })
  });
  Object.defineProperty(selected, 'skill_context', {
    enumerable: false,
    configurable: false,
    writable: false,
    value: skillContext
  });
  Object.defineProperty(selected, 'full_knowledge_context', {
    enumerable: false,
    configurable: false,
    writable: false,
    value: fullKnowledgeContext
  });
  return selected;
}

export async function listKnowledgeMounts({
  paths = [],
  identity_scope,
  identityScope,
  auth_context,
  authContext
} = {}) {
  const dataSets = await loadKnowledgeSources(paths);
  const requesterScope = identity_scope || identityScope || auth_context || authContext || {};
  const mounts = knowledgeMountDescriptors(dataSets).map((mount) => {
    const dataSet = dataSets.find((item) => mountIdForPath(item.sourcePath) === mount.id);
    const readableCount = (dataSet?.data?.documents || []).filter((doc) => (
      canReadIdentityScopedRecord(identityScopeForDocument(doc), requesterScope)
    )).length;
    return {
      ...mount,
      document_count: readableCount,
      internal_source: portableSource(dataSet?.sourcePath)
    };
  });
  return Object.freeze({
    schema_version: 'assistant.knowledge_mounts.v1',
    mounts: Object.freeze(mounts),
    document_count: mounts.reduce((total, mount) => total + mount.document_count, 0)
  });
}

export async function searchMountedKnowledge({
  query,
  message,
  mount_ids,
  mountIds,
  paths = [],
  identity_scope,
  identityScope,
  auth_context,
  authContext,
  limit = 12
} = {}) {
  const selectedPaths = selectMountedPaths(paths, mount_ids || mountIds);
  const documents = await retrieveKnowledge({
    message: sanitizeContextText(query || message, 2_000),
    paths: selectedPaths,
    identity_scope: identity_scope || identityScope || auth_context || authContext || {},
    limit: Math.min(12, Math.max(1, Number(limit) || 12)),
    selectionLimit: 12,
    selectionMaxChars: 24_000,
    skillsEnabled: false,
    fullKnowledgeEnabled: false
  });
  const customerVisibleDocuments = documents.filter(isCustomerVisibleKnowledge);
  return Object.freeze({
    schema_version: 'assistant.knowledge_search.v1',
    query: sanitizeContextText(query || message, 2_000),
    results: Object.freeze(customerVisibleDocuments.map((doc) => {
      const documentId = sanitizeContextString(doc.id, 300);
      const canonicalId = sanitizeContextString(doc.canonical_id || doc.id, 300);
      return Object.freeze({
        id: canonicalId,
        document_id: documentId,
        canonical_id: canonicalId,
        mount_id: knowledgeMountIdForDocument(doc),
        source: sanitizeContextString(doc.source, 160),
        source_kind: sanitizeContextString(doc.source_kind, 160),
        title: sanitizePageContextText(doc.title, 300),
        summary: sanitizePageContextText(doc.summary || doc.content, 500),
        content_excerpt: sanitizePageContextText(doc.content, 1_200),
        evidence_role: doc.evidence_role,
        citation_allowed: isCustomerVisibleKnowledge(doc)
          && Boolean(normalizePublicDocumentationUrl(doc.url)),
        visibility: sanitizeContextString(doc.visibility || doc.audience, 40),
        customer_visible: isCustomerVisibleKnowledge(doc),
        url: normalizePublicDocumentationUrl(doc.url) || null
      });
    }))
  });
}

export async function loadMountedKnowledgeDocument({
  id,
  document_id,
  documentId,
  mount_id,
  mountId,
  include_adjacent = false,
  includeAdjacent = false,
  paths = [],
  identity_scope,
  identityScope,
  auth_context,
  authContext
} = {}) {
  const requestedId = sanitizeContextString(id || document_id || documentId, 300);
  if (!requestedId) throw knowledgeToolError('knowledge_document_id_required');
  const selectedPaths = selectMountedPaths(paths, [mount_id || mountId].filter(Boolean));
  const requesterScope = identity_scope || identityScope || auth_context || authContext || {};
  const dataSets = await loadKnowledgeSources(selectedPaths);
  const groups = reassembledKnowledgeGroups(dataSets, requesterScope);
  const canonicalId = resolveMountedDocumentCanonicalId(
    dataSets,
    requesterScope,
    requestedId
  );
  const index = groups.findIndex((doc) => (
    (doc.id === canonicalId || doc.canonical_id === canonicalId)
      && isCustomerVisibleKnowledge(doc)
  ));
  if (index < 0) throw knowledgeToolError('knowledge_document_not_found');
  const adjacent = include_adjacent || includeAdjacent
    ? groups.slice(Math.max(0, index - 1), index + 2).filter((doc, itemIndex) => (
        itemIndex + Math.max(0, index - 1) !== index
          && isCustomerVisibleKnowledge(doc)
      ))
    : [];
  return Object.freeze({
    schema_version: 'assistant.knowledge_document.v1',
    document: Object.freeze(groups[index]),
    adjacent_documents: Object.freeze(adjacent.map((doc) => Object.freeze({
      id: doc.id,
      canonical_id: doc.canonical_id,
      mount_id: doc.mount_id,
      title: doc.title,
      heading_path: doc.heading_path,
      content: sanitizeKnowledgeText(doc.content, Number.MAX_SAFE_INTEGER),
      evidence_role: doc.evidence_role,
      visibility: doc.visibility,
      customer_visible: doc.customer_visible,
      source: doc.source,
      source_kind: doc.source_kind,
      citation_allowed: doc.citation_allowed,
      url: doc.url
    })))
  });
}

export async function loadMountedSkill({
  id,
  skill_id,
  skillId,
  paths = [],
  skillProfilesPath = ''
} = {}) {
  const requestedId = sanitizeContextString(id || skill_id || skillId, 120);
  if (!['support-workflows', 'support-guidance'].includes(requestedId)) {
    throw knowledgeToolError('skill_id_invalid');
  }
  const context = await loadMountedSkillContext({
    enabled: true,
    filePath: skillProfilesPath,
    knowledgeDataSets: await loadKnowledgeSources(paths)
  });
  if (context.status !== 'mounted') {
    throw knowledgeToolError(context.reason || 'skill_registry_unavailable');
  }
  const skill = context.skills.find((item) => item.id === requestedId);
  if (!skill) throw knowledgeToolError('skill_not_found');
  return Object.freeze({
    schema_version: 'assistant.loaded_skill.v1',
    skill
  });
}

function buildFullKnowledgeContextFromDataSets(dataSets, {
  requesterScope = {}
} = {}) {
  const cacheKey = dataSets.every((item) => !item.inline)
    ? dataSets.map((item) => item.sourcePath).join('|')
    : '';
  let normalizedDocuments = cacheKey ? fullContextCache.get(cacheKey) : null;
  if (!normalizedDocuments) {
    normalizedDocuments = [];
    for (const { sourcePath, data } of dataSets) {
      for (const raw of data.documents || []) {
        normalizedDocuments.push(normalizeKnowledgeDocument(raw, sourcePath));
      }
    }
    if (cacheKey) fullContextCache.set(cacheKey, normalizedDocuments);
  }

  const groups = new Map();
  for (const doc of normalizedDocuments) {
    if (
      !isCustomerVisibleKnowledge(doc)
      || !canReadIdentityScopedRecord(identityScopeForDocument(doc), requesterScope)
    ) continue;
    const groupKey = [
      String(doc.source || 'local_knowledge'),
      String(doc.canonical_id || doc.id || doc.content_hash)
    ].join('|');
    const group = groups.get(groupKey) || [];
    group.push(doc);
    groups.set(groupKey, group);
  }
  const documents = [...groups.values()].map(reassembleKnowledgeDocument);
  const context = {
    schema_version: 'assistant.full_knowledge.v1',
    mode: 'full_reassembled_context',
    chunk_storage_retained: true,
    mounts: knowledgeMountDescriptors(dataSets),
    documents
  };
  const contextChars = JSON.stringify(context).length;
  return Object.freeze({
    ...context,
    document_count: documents.length,
    context_chars: contextChars
  });
}

function reassembledKnowledgeGroups(dataSets, requesterScope) {
  const groups = new Map();
  for (const { sourcePath, data } of dataSets) {
    for (const raw of data.documents || []) {
      const doc = normalizeKnowledgeDocument(raw, sourcePath);
      if (
        !isCustomerVisibleKnowledge(doc)
        || !canReadIdentityScopedRecord(identityScopeForDocument(doc), requesterScope)
      ) continue;
      const groupKey = [
        String(doc.source || portableSource(sourcePath)),
        String(doc.canonical_id || doc.id || doc.content_hash)
      ].join('|');
      const group = groups.get(groupKey) || [];
      group.push(doc);
      groups.set(groupKey, group);
    }
  }
  return [...groups.values()].map(reassembleKnowledgeDocument);
}

function resolveMountedDocumentCanonicalId(dataSets, requesterScope, requestedId) {
  const readableDocuments = [];
  for (const { sourcePath, data } of dataSets) {
    for (const raw of data.documents || []) {
      const doc = normalizeKnowledgeDocument(raw, sourcePath);
      if (
        !isCustomerVisibleKnowledge(doc)
        || !canReadIdentityScopedRecord(identityScopeForDocument(doc), requesterScope)
      ) {
        continue;
      }
      readableDocuments.push(doc);
    }
  }
  const canonicalMatch = readableDocuments.find((doc) => (
    doc.canonical_id === requestedId
  ));
  if (canonicalMatch) return requestedId;

  const documentMatch = readableDocuments.find((doc) => (
    doc.id === requestedId || doc.document_id === requestedId
  ));
  if (documentMatch) {
    return String(documentMatch.canonical_id || documentMatch.id || requestedId);
  }
  return requestedId;
}

function selectMountedPaths(paths, requestedMountIds = []) {
  const ids = Array.isArray(requestedMountIds)
    ? requestedMountIds.filter(Boolean).map((item) => sanitizeContextString(item, 120))
    : [];
  const configuredMountIds = new Set(paths.map(mountIdForPath));
  for (const id of ids) {
    if (!configuredMountIds.has(id)) {
      throw knowledgeToolError('knowledge_mount_invalid');
    }
  }
  if (ids.length === 0) return paths;
  const allowed = new Set(ids);
  return paths.filter((filePath) => allowed.has(mountIdForPath(filePath)));
}

function reassembleKnowledgeDocument(parts = []) {
  const sorted = [...parts].sort((left, right) => (
    Number(left.chunk_index || 0) - Number(right.chunk_index || 0)
  ));
  const first = sorted[0] || {};
  return {
    id: String(first.canonical_id || first.id || ''),
    title: sanitizePageContextText(first.title, 300),
    heading_path: (first.heading_path || []).slice(0, 12).map((item) => (
      sanitizePageContextText(item, 200)
    )),
    content: sanitizeKnowledgeText(
      reassembleKnowledgeContent(sorted),
      Number.MAX_SAFE_INTEGER
    ),
    url: normalizePublicDocumentationUrl(first.url) || null,
    source_url: first.url && !normalizePublicDocumentationUrl(first.url)
      ? sanitizeContextText(first.url, 500)
      : null,
    citation_allowed: isCustomerVisibleKnowledge(first)
      && Boolean(normalizePublicDocumentationUrl(first.url)),
    evidence_role: first.evidence_role,
    visibility: sanitizeContextString(first.visibility || first.audience, 40),
    customer_visible: sorted.length > 0 && sorted.every(isCustomerVisibleKnowledge),
    source: String(first.source || ''),
    source_kind: String(first.source_kind || ''),
    source_file: sanitizeContextText(first.source_file, 300),
    source_commit: sanitizeContextText(first.source_commit, 80),
    mount_id: knowledgeMountIdForDocument(first),
    canonical_id: String(first.canonical_id || first.id || ''),
    identity_scope: identityScopeForDocument(first)
  };
}

function reassembleKnowledgeContent(documents = []) {
  let content = '';
  for (const document of documents) {
    const next = String(document.content || '').trim();
    if (!next) continue;
    if (!content) {
      content = next;
      continue;
    }

    const maxOverlap = Math.min(
      KNOWLEDGE_CHUNK_OVERLAP,
      content.length,
      next.length
    );
    let overlap = 0;
    for (let length = maxOverlap; length > 0; length -= 1) {
      if (content.endsWith(next.slice(0, length))) {
        overlap = length;
        break;
      }
    }
    content += overlap > 0
      ? next.slice(overlap)
      : `\n\n${next}`;
  }
  return content;
}

function knowledgeMountDescriptors(dataSets = []) {
  return dataSets.map(({ sourcePath, data }) => {
    const id = mountIdForPath(sourcePath);
    const definition = KNOWLEDGE_MOUNTS[id];
    const documents = (Array.isArray(data.documents) ? data.documents : [])
      .map((document) => normalizeKnowledgeDocument(document, sourcePath));
    const customerVisible = documents.length > 0
      && documents.every(isCustomerVisibleKnowledge);
    return {
      id,
      uri: definition?.uri || `knowledge://${id}`,
      role: definition?.role || 'additional_knowledge',
      version: Number(data.version) || 1,
      knowledge_schema_version: String(data.knowledge_schema_version || ''),
      document_count: customerVisible ? documents.length : 0,
      visibility: customerVisible ? 'customer' : 'internal',
      customer_visible: customerVisible,
      provenance: safeMountProvenance(data.source)
    };
  }).filter((mount) => mount.id);
}

function safeMountProvenance(source = {}) {
  const repositories = Array.isArray(source?.repositories)
    ? source.repositories.map((item) => ({
        id: sanitizeContextString(item.id, 120),
        repository: sanitizeContextString(item.repository, 400),
        source_commit: sanitizeContextString(item.source_commit, 80)
      }))
    : [];
  return {
    type: sanitizeContextString(source?.type, 160),
    repository: sanitizeContextString(source?.repository, 400),
    source_commit: sanitizeContextString(source?.source_commit, 80),
    docs_root_url: sanitizeContextString(source?.docs_root_url, 400),
    repositories
  };
}

function mountIdForPath(filePath) {
  const basename = path.basename(String(filePath || ''));
  return Object.entries(KNOWLEDGE_MOUNTS)
    .find(([, definition]) => definition.file === basename)?.[0]
    || basename.replace(/\.json$/u, '');
}

function knowledgeMountIdForDocument(doc = {}) {
  if (doc.mount_id || doc.mountId) {
    return String(doc.mount_id || doc.mountId).replace(/^knowledge:\/\//u, '');
  }
  const source = String(doc.source || '');
  return source ? mountIdForPath(source) : 'additional-knowledge';
}

function emptyFullKnowledgeContext(reason) {
  return Object.freeze({
    schema_version: 'assistant.full_knowledge.v1',
    mode: 'disabled',
    reason,
    mounts: Object.freeze([]),
    documents: Object.freeze([]),
    document_count: 0,
    context_chars: 0
  });
}

function knowledgeToolError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function knowledgeWarmupError(code) {
  const error = new Error(code);
  error.code = code;
  error.statusCode = 503;
  return error;
}

function selectCandidatePool(ranked, {
  limit,
  perSource
}) {
  if (ranked.length <= limit) return ranked;

  const selectedIds = new Set();
  const sourceCounts = new Map();
  for (const doc of ranked) {
    const sourceKey = [
      String(doc.source || portableSource(doc.sourcePath)),
      String(doc.source_kind || 'knowledge')
    ].join('|');
    const count = sourceCounts.get(sourceKey) || 0;
    if (count >= perSource) continue;
    selectedIds.add(doc.id);
    sourceCounts.set(sourceKey, count + 1);
  }

  for (const doc of ranked) {
    if (selectedIds.size >= limit) break;
    selectedIds.add(doc.id);
  }

  return ranked.filter((doc) => selectedIds.has(doc.id)).slice(0, limit);
}

function orderCandidatesForPacking(candidates, {
  apiQuestion = false,
  requestedSection = ''
} = {}) {
  if (!apiQuestion) return candidates;

  const exactOperations = candidates.filter((doc) => (
    doc.source_kind === 'openapi' && doc.exact_api_match
  ));
  const preferredOperations = exactOperations.length > 0
    ? [...exactOperations].sort((left, right) => (
        apiSectionRank(left, requestedSection) - apiSectionRank(right, requestedSection)
        || Number(left.chunk_index || 0) - Number(right.chunk_index || 0)
        || compareRankedDocuments(left, right)
      ))
    : semanticOpenApiFallback(candidates);
  if (preferredOperations.length === 0) return candidates;

  const exactIds = new Set(preferredOperations.map((doc) => doc.id));
  const relatedGuides = candidates.filter((doc) => (
    !exactIds.has(doc.id) && doc.source_kind !== 'openapi'
  ));
  const remainingOperations = candidates.filter((doc) => (
    !exactIds.has(doc.id) && doc.source_kind === 'openapi'
  ));
  return [...preferredOperations, ...relatedGuides, ...remainingOperations];
}

function pairComplementaryEvidence(candidates, {
  exactApiOperationFound = false
} = {}) {
  if (exactApiOperationFound || candidates.length < 2) return candidates;
  const first = candidates[0];
  const family = evidenceFamily(first);
  if (!['official', 'faq'].includes(family)) return candidates;

  const complementaryFamily = family === 'official' ? 'faq' : 'official';
  const minimumScore = Math.max(4, Math.max(0, Number(first.score) || 0) * 0.2);
  const primaryProfile = knowledgeRelationshipProfile(first);
  const companion = candidates
    .filter((candidate) => (
      evidenceFamily(candidate) === complementaryFamily
      && Math.max(0, Number(candidate.score) || 0) >= minimumScore
    ))
    .map((candidate) => ({
      candidate,
      relationshipScore: complementaryEvidenceScore(primaryProfile, candidate)
    }))
    .sort((left, right) => (
      right.relationshipScore - left.relationshipScore
      || compareRankedDocuments(left.candidate, right.candidate)
    ))[0]?.candidate;
  if (!companion) return candidates;

  return [
    first,
    {
      ...companion,
      complementary_evidence_to: first.id
    },
    ...candidates.filter((candidate) => (
      candidate.id !== first.id && candidate.id !== companion.id
    ))
  ];
}

function expandAdjacentKnowledgeCandidates(candidates, indexedDocuments = []) {
  const candidateScores = new Map(
    candidates.map((candidate) => [candidate.id, Number(candidate.score) || 0])
  );
  const groups = new Map();
  for (const { document, sourcePath } of indexedDocuments) {
    if (
      document.source_kind !== 'llms-full'
      || !document.canonical_id
      || Number(document.chunk_count) <= 1
    ) {
      continue;
    }
    const group = groups.get(document.canonical_id) || [];
    group.push({
      ...document,
      sourcePath
    });
    groups.set(document.canonical_id, group);
  }
  for (const group of groups.values()) {
    group.sort((left, right) => (
      Number(left.chunk_index || 0) - Number(right.chunk_index || 0)
    ));
  }

  const expanded = [];
  const addedIds = new Set();
  for (const candidate of candidates) {
    if (!addedIds.has(candidate.id)) {
      expanded.push(candidate);
      addedIds.add(candidate.id);
    }
    const neighbor = preferredAdjacentDocument(
      candidate,
      groups.get(candidate.canonical_id) || [],
      candidateScores
    );
    if (!neighbor || addedIds.has(neighbor.id)) continue;
    expanded.push({
      ...neighbor,
      score: candidateScores.get(neighbor.id)
        || Math.max(0.0001, (Number(candidate.score) || 0) * 0.98),
      exact_api_match: false,
      adjacent_to: candidate.id
    });
    addedIds.add(neighbor.id);
  }
  return expanded;
}

function preferredAdjacentDocument(candidate, group, candidateScores) {
  if (
    candidate.source_kind !== 'llms-full'
    || Number(candidate.chunk_count) <= 1
    || group.length <= 1
  ) {
    return null;
  }
  const chunkIndex = Number(candidate.chunk_index) || 0;
  const previous = group.find((doc) => Number(doc.chunk_index) === chunkIndex - 1);
  const next = group.find((doc) => Number(doc.chunk_index) === chunkIndex + 1);
  const content = String(candidate.content || '').trim();
  if (/[:：]\s*$/u.test(content) && next) return next;
  if (/^(?:\||[-*]\s|\d+[.)]\s)/u.test(content) && previous) return previous;

  return [previous, next]
    .filter(Boolean)
    .sort((left, right) => (
      (candidateScores.get(right.id) || 0) - (candidateScores.get(left.id) || 0)
      || Math.abs(Number(left.chunk_index) - chunkIndex)
        - Math.abs(Number(right.chunk_index) - chunkIndex)
    ))[0] || null;
}

function evidenceFamily(doc = {}) {
  if (
    doc.source === 'primary_documentation'
    || ['openapi', 'llms-full', 'seed-markdown'].includes(String(doc.source_kind || ''))
  ) {
    return 'official';
  }
  if (
    /faq/i.test(String(doc.source_kind || ''))
    || /faq/i.test(String(doc.source || ''))
  ) {
    return 'faq';
  }
  return 'other';
}

function complementaryEvidenceScore(primaryProfile, candidate = {}) {
  const candidateText = knowledgeRelationshipText(candidate);
  const candidatePaths = new Set(extractApiPaths(candidateText));
  let sharedPaths = 0;
  for (const apiPath of primaryProfile.apiPaths) {
    if (candidatePaths.has(apiPath)) sharedPaths += 1;
  }

  const candidateTerms = new Set(tokenizeKnowledgeQuery(candidateText));
  let sharedTerms = 0;
  for (const term of primaryProfile.terms) {
    if (
      !GENERIC_API_TERMS.has(term)
      && candidateTerms.has(term)
    ) {
      sharedTerms += 1;
    }
  }

  const sameCategory = primaryProfile.category
    && candidate.category
    && primaryProfile.category === candidate.category;
  return Math.max(0, Number(candidate.score) || 0)
    + (sharedPaths * 120)
    + (Math.min(20, sharedTerms) * 3)
    + (sameCategory ? 12 : 0);
}

function knowledgeRelationshipProfile(doc = {}) {
  const text = knowledgeRelationshipText(doc);
  return {
    category: doc.category,
    apiPaths: new Set(extractApiPaths(text)),
    terms: new Set(tokenizeKnowledgeQuery(text))
  };
}

function knowledgeRelationshipText(doc = {}) {
  return [
    doc.title,
    doc.summary,
    doc.canonical_question,
    ...(doc.tags || []),
    ...(doc.aliases || []),
    ...(doc.question_variants || []),
    doc.content,
    doc.answer_template
  ].filter(Boolean).join(' ');
}

function semanticOpenApiFallback(candidates) {
  const bestCandidate = candidates[0];
  const bestOpenApi = candidates.find((doc) => doc.source_kind === 'openapi');
  if (!bestCandidate || !bestOpenApi) return [];
  const topScore = Math.max(0, Number(bestCandidate.score) || 0);
  const openApiScore = Math.max(0, Number(bestOpenApi.score) || 0);
  if (topScore <= 0 || openApiScore / topScore < 0.5) return [];
  return [bestOpenApi];
}

function apiSectionRank(doc, requestedSection) {
  const section = String(doc.openapi_section || 'overview').toLowerCase();
  if (section === 'overview') return 0;
  if (requestedSection && section === requestedSection) return 1;
  return requestedSection ? 3 : 2;
}

function knowledgeIndexFor(dataSets, requesterScope) {
  const cacheable = dataSets.every((item) => !item.inline);
  const cacheKey = cacheable
    ? dataSets.map((item) => item.sourcePath).join('|')
    : '';
  let indexedDocuments = cacheKey ? indexCache.get(cacheKey) : null;
  if (!indexedDocuments) {
    indexedDocuments = dataSets.flatMap(({ sourcePath, data }) => (data.documents || [])
      .map((doc) => indexDocument(normalizeKnowledgeDocument(doc, sourcePath), sourcePath)));
    if (cacheKey) indexCache.set(cacheKey, indexedDocuments);
  }

  const documents = indexedDocuments.filter(({ document }) => (
    canReadIdentityScopedRecord(identityScopeForDocument(document), requesterScope)
  ));
  const documentFrequency = new Map();
  const fieldTotals = Object.fromEntries(Object.keys(FIELD_WEIGHTS).map((field) => [field, 0]));

  for (const indexed of documents) {
    for (const field of Object.keys(FIELD_WEIGHTS)) {
      fieldTotals[field] += indexed.fieldLengths[field];
    }
    for (const term of indexed.allTerms) {
      documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1);
    }
  }

  const count = Math.max(1, documents.length);
  const index = {
    documents,
    documentFrequency,
    documentCount: count,
    averageFieldLength: Object.fromEntries(
      Object.entries(fieldTotals).map(([field, total]) => [field, Math.max(1, total / count)])
    )
  };
  return index;
}

function indexDocument(document, sourcePath) {
  const fields = {
    operation: tokenizeDocumentText([
      document.method,
      document.path,
      document.operation_id,
      document.url
    ].filter(Boolean).join(' ')),
    title: tokenizeDocumentText(document.title),
    heading: tokenizeDocumentText((document.heading_path || []).join(' ')),
    aliases: tokenizeDocumentText([
      ...(document.aliases || []),
      ...(document.search_concepts || []),
      ...(document.keywords || []),
      ...(document.question_variants || []),
      document.category,
      document.module,
      document.source_repo,
      document.source_file
    ].filter(Boolean).join(' ')),
    summary: tokenizeDocumentText([document.summary, document.canonical_question].filter(Boolean).join(' ')),
    content: tokenizeDocumentText([
      document.answer_template,
      searchableKnowledgeContent(document.content)
    ].filter(Boolean).join(' '))
  };
  return {
    document,
    sourcePath,
    fields: Object.fromEntries(
      Object.entries(fields).map(([field, terms]) => [field, termFrequency(terms)])
    ),
    fieldLengths: Object.fromEntries(
      Object.entries(fields).map(([field, terms]) => [field, terms.length])
    ),
    allTerms: new Set(Object.values(fields).flat())
  };
}

function bm25fScore(index, indexed, queryTerms) {
  let score = 0;
  for (const [term, queryWeight] of queryTerms) {
    const documentFrequency = index.documentFrequency.get(term) || 0;
    if (!documentFrequency) continue;
    const inverseDocumentFrequency = Math.log(
      1 + ((index.documentCount - documentFrequency + 0.5) / (documentFrequency + 0.5))
    );

    let weightedFrequency = 0;
    for (const [field, fieldWeight] of Object.entries(FIELD_WEIGHTS)) {
      const frequency = indexed.fields[field].get(term) || 0;
      if (!frequency) continue;
      const length = indexed.fieldLengths[field] || 0;
      const averageLength = index.averageFieldLength[field] || 1;
      const lengthNormalization = 0.25 + 0.75 * (length / averageLength);
      weightedFrequency += fieldWeight * (frequency / lengthNormalization);
    }
    if (!weightedFrequency) continue;

    score += queryWeight
      * inverseDocumentFrequency
      * ((weightedFrequency * 2.2) / (1.2 + weightedFrequency));
  }
  return score;
}

function packKnowledgeContext(candidates, {
  limit,
  maxChars
}) {
  const documents = [];
  const contentHashes = new Set();
  const canonicalCounts = new Map();
  const titleOwners = new Map();
  let contextChars = 0;
  let deduplicatedCount = 0;

  for (const doc of candidates) {
    if (documents.length >= limit) break;
    const content = String(doc.content || '');
    const contentHash = doc.content_hash || hashText(content);
    const canonicalId = String(doc.canonical_id || doc.id || contentHash);
    const titleKey = normalizeMatchText(doc.title);
    const titleOwner = titleKey ? titleOwners.get(titleKey) : '';
    if (contentHashes.has(contentHash) || (canonicalCounts.get(canonicalId) || 0) >= 2) {
      deduplicatedCount += 1;
      continue;
    }
    if (titleOwner && titleOwner !== canonicalId && isSkillReference(doc)) {
      deduplicatedCount += 1;
      continue;
    }
    const documentChars = serializedKnowledgeChars(doc);
    if (contextChars + documentChars > maxChars) continue;

    contentHashes.add(contentHash);
    canonicalCounts.set(canonicalId, (canonicalCounts.get(canonicalId) || 0) + 1);
    if (titleKey) titleOwners.set(titleKey, canonicalId);
    contextChars += documentChars;
    documents.push(doc);
  }

  return {
    documents,
    contextChars,
    deduplicatedCount
  };
}

function serializedKnowledgeChars(doc = {}) {
  const publicUrl = normalizePublicDocumentationUrl(doc.url);
  return JSON.stringify({
    id: String(doc.id || ''),
    title: String(doc.title || ''),
    content: String(doc.content || ''),
    citation_allowed: isCustomerVisibleKnowledge(doc),
    url: publicUrl || null,
    evidence_role: ['support_workflows', 'support_guidance'].includes(String(doc.source || ''))
      ? 'implementation_playbook'
      : 'public_reference'
  }).length + 2;
}

function normalizeKnowledgeDocument(doc = {}, sourcePath = '') {
  const normalized = {
    ...doc
  };

  if (normalized.schema_version === 'assistant.qa_record.v1') {
    normalized.question_variants = stringList(normalized.question_variants);
    normalized.required_context = stringList(normalized.required_context);
    normalized.safety_flags = stringList(normalized.safety_flags);
    normalized.eval_fixture_ids = stringList(normalized.eval_fixture_ids);
    normalized.citations = Array.isArray(normalized.citations) ? normalized.citations : [];
    normalized.module = stringValue(normalized.module);
    normalized.intent = stringValue(normalized.intent);
    normalized.answer_template = stringValue(normalized.answer_template);
    normalized.title = normalized.title || titleFromQaRecord(normalized);
    normalized.category = normalized.category || normalized.module || normalized.intent || 'qa';
    normalized.tags = unique([
      ...(Array.isArray(normalized.tags) ? normalized.tags : []),
      normalized.module,
      normalized.intent,
      ...normalized.safety_flags
    ].filter(Boolean));
    normalized.keywords = unique([
      ...(Array.isArray(normalized.keywords) ? normalized.keywords : []),
      ...normalized.question_variants,
      ...normalized.required_context
    ].filter(Boolean));
    normalized.summary = normalized.summary || normalized.answer_template.slice(0, 240);
    normalized.content = normalized.content || normalized.answer_template;
    normalized.url = normalized.url || normalized.citations[0]?.url || '';
    normalized.source_kind = normalized.source_kind || 'qa_record';
  }

  normalized.source = normalized.source || portableSource(sourcePath);
  const declaredEvidenceRole = String(
    normalized.evidence_role ?? normalized.evidenceRole ?? ''
  ).trim();
  normalized.evidence_role = declaredEvidenceRole || (
    isSkillReference(normalized) ? 'implementation_playbook' : 'public_reference'
  );
  delete normalized.evidenceRole;
  normalized.citation_allowed = isCustomerVisibleKnowledge(normalized)
    && Boolean(normalizePublicDocumentationUrl(normalized.url));
  normalized.canonical_id = normalized.canonical_id || normalized.id;
  normalized.document_id = normalized.document_id || normalized.id || normalized.canonical_id;
  normalized.mount_id = normalized.mount_id || knowledgeMountIdForDocument(normalized);
  normalized.content_hash = normalized.content_hash || hashText(normalized.content || normalized.answer_template);
  return normalized;
}

function weightedQueryTerms({
  messageText,
  pageText,
  historyText
}) {
  const weighted = new Map();
  addWeightedTerms(weighted, tokenizeQueryText(messageText), 1);
  addWeightedTerms(weighted, tokenizeQueryText(pageText), 0.2);
  addWeightedTerms(weighted, tokenizeQueryText(historyText), 0.1);
  return weighted;
}

function addWeightedTerms(target, terms, weight) {
  for (const term of terms) {
    target.set(term, Math.max(target.get(term) || 0, weight));
  }
}

function tokenizeQueryText(value) {
  return tokenizeKnowledgeQuery(value);
}

function tokenizeDocumentText(value) {
  return tokenizeKnowledgeQuery(value);
}

function tokenizeKnowledgeQuery(value) {
  const text = String(value || '').toLowerCase();
  const tokens = [];
  const latinTokens = text.match(/[a-z0-9][a-z0-9_{}./-]{1,}/gi) || [];
  tokens.push(...latinTokens);
  for (const token of latinTokens) {
    tokens.push(...token.split(/[_{}./-]+/).filter((part) => part.length > 1));
  }

  for (const segment of text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+/gu) || []) {
    if (segment.length >= 2) tokens.push(segment);
    for (const width of [2, 3]) {
      for (let index = 0; index <= segment.length - width; index += 1) {
        tokens.push(segment.slice(index, index + width));
      }
    }
  }

  return unique(tokens
    .map((token) => token.toLowerCase())
    .filter((token) => token && !QUERY_STOP_WORDS.has(token)));
}

function termFrequency(terms) {
  const frequencies = new Map();
  for (const term of terms) frequencies.set(term, (frequencies.get(term) || 0) + 1);
  return frequencies;
}

function tokenOverlap(left, right, {
  ignored = new Set()
} = {}) {
  let matches = 0;
  for (const term of left) {
    if (!ignored.has(term) && right.has(term)) matches += 1;
  }
  return matches;
}

function tokenCoverage(left, right, {
  ignored = new Set()
} = {}) {
  let matches = 0;
  let total = 0;
  for (const term of left) {
    if (ignored.has(term)) continue;
    total += 1;
    if (right.has(term)) matches += 1;
  }
  return total > 0 ? matches / total : 0;
}

function questionVariantSimilarity(message, variants = []) {
  const messageTerms = new Set(tokenizeQueryText(message));
  let best = 0;
  for (const variant of variants || []) {
    const variantTerms = new Set(tokenizeQueryText(variant));
    if (variantTerms.size === 0) continue;
    let intersection = 0;
    for (const term of messageTerms) {
      if (variantTerms.has(term)) intersection += 1;
    }
    const denominator = Math.max(1, Math.min(messageTerms.size, variantTerms.size));
    best = Math.max(best, intersection / denominator);
  }
  return best;
}

function informationQualityFactor(doc = {}) {
  const length = String(doc.content || doc.answer_template || '').trim().length;
  if (length < 60) return 0.45;
  if (length < 140) return 0.7;
  if (length < 240) return 0.85;
  return 1;
}

function searchableKnowledgeContent(value) {
  return String(value || '')
    .split(/\n/)
    .filter((line) => !/^(?:Auth boundary|Execution boundary):/i.test(line.trim()))
    .join('\n');
}

function compareRankedDocuments(left, right) {
  return right.score - left.score
    || Number(right.source_priority || 0) - Number(left.source_priority || 0)
    || String(left.id || '').localeCompare(String(right.id || ''));
}

function sourceAuthorityBonus(doc, {
  apiQuestion
}) {
  if (apiQuestion && doc.source_kind === 'openapi') return 8;
  if (doc.source === 'primary_documentation') return 4;
  if (doc.source === 'support_workflows') return 2;
  if (doc.source === 'support_guidance') return 1;
  return 0;
}

function strongSemanticOpenApiMatch({
  messageText,
  doc,
  messageOverlap
}) {
  if (searchConceptMatch(messageText, doc.search_concepts)) return true;
  return messageOverlap >= 2;
}

function searchConceptMatch(message, concepts = []) {
  const normalizedMessage = normalizeMatchText(message);
  if (!normalizedMessage) return false;
  return concepts.filter(Boolean).some((concept) => {
    const normalizedConcept = normalizeMatchText(concept);
    return normalizedConcept.length >= 2
      && normalizedMessage.includes(normalizedConcept);
  });
}

function isApiStructureQuestion(value) {
  const message = String(value || '');
  if (/\b(?:get|post|put|patch|delete)\b\s*\/|\/[a-z0-9{}_-]+(?:\/[a-z0-9{}_-]+)*/i.test(message)) {
    return true;
  }
  if (/字段|参数|请求体|响应|状态码|request|response|body|required|idempotency|幂等/i.test(message)) {
    return true;
  }
  if (/[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*\b/.test(message) && /怎么|how|use|调用|使用/i.test(message)) {
    return true;
  }
  const apiMarker = /\bapi\b|endpoint|接口/i.test(message);
  const structureSignal = /怎么|创建|调用|接入|使用|how\s+to|create|call|integrate/i
    .test(message);
  return apiMarker && structureSignal;
}

function rootDocumentBonus(message, doc = {}) {
  if (!/(?:首页|索引|\bhome\b|\bindex\b)/i.test(String(message || ''))) return 0;
  try {
    const url = new URL(String(doc.url || ''));
    return url.pathname === '/' || url.pathname === '' ? 180 : 0;
  } catch {
    return 0;
  }
}

function requestedApiSection(value) {
  const message = String(value || '');
  if (/响应|response|status\s*code|状态码/i.test(message)) return 'response';
  if (/示例|example|sample|curl/i.test(message)) return 'examples';
  if (/字段|参数|请求体|request|body|required/i.test(message)) return 'request';
  return '';
}

function sourceMentionBonus(message, doc = {}) {
  const normalizedMessage = normalizeSourceName(message);
  const candidates = [
    doc.source_repo,
    doc.source,
    doc.source_file
  ].map(normalizeSourceName).filter((value) => value.length >= 6);
  return candidates.some((value) => normalizedMessage.includes(value)) ? 100 : 0;
}

function normalizeSourceName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/skills?/g, 'skill')
    .replace(/[^a-z0-9]+/g, '');
}

function isSkillReference(doc = {}) {
  return ['support_workflows', 'support_guidance'].includes(String(doc.source || ''))
    || /skill-reference/i.test(String(doc.source_kind || ''));
}

function normalizedPhraseMatch(message, values = []) {
  const normalizedMessage = normalizeMatchText(message);
  if (!normalizedMessage) return false;
  return values.filter(Boolean).some((value) => {
    const normalizedValue = normalizeMatchText(value);
    return normalizedValue === normalizedMessage
      || (normalizedValue.length >= 4 && normalizedMessage.includes(normalizedValue))
      || (normalizedMessage.length >= 4 && normalizedValue.includes(normalizedMessage));
  });
}

function strongTitleMatch(message, values = []) {
  const normalizedMessage = normalizeMatchText(message);
  if (!normalizedMessage) return false;
  return values.filter(Boolean).some((value) => {
    const normalizedValue = normalizeMatchText(value);
    if (!normalizedValue) return false;
    if (normalizedValue === normalizedMessage) return true;
    const titleTerms = new Set(tokenizeQueryText(value));
    if (titleTerms.size < 2) return false;
    return normalizedMessage.includes(normalizedValue)
      || normalizedValue.includes(normalizedMessage);
  });
}

function recentConversationText(value = {}) {
  const turns = Array.isArray(value?.turns)
    ? value.turns
    : Array.isArray(value)
      ? value
      : [];
  return turns
    .slice(-2)
    .map((turn) => turn?.message || turn?.user_message || turn?.question || '')
    .filter(Boolean)
    .join(' ')
    .slice(0, 600)
    .toLowerCase();
}

function identityScopeForDocument(doc = {}) {
  const scope = doc.identity_scope
    || doc.identityScope
    || doc.auth_context
    || doc.authContext
    || doc.access_scope
    || doc.accessScope
    || doc.metadata?.identity_scope
    || doc.metadata?.identityScope
    || doc.metadata?.auth_context
    || doc.metadata?.authContext
    || doc.metadata?.access_scope
    || doc.metadata?.accessScope;
  if (scope === undefined || scope === null) return {};
  if (typeof scope !== 'object' || Array.isArray(scope) || Object.keys(scope).length === 0) {
    return { scoped: true };
  }
  return scope;
}

async function loadKnowledgeSources(paths) {
  const existingPaths = [];
  let declaredBytes = 0;
  for (const item of paths) {
    try {
      const stats = await fs.stat(item);
      if (stats.size > MAX_KNOWLEDGE_FILE_BYTES) {
        throw knowledgeSourceTooLarge('knowledge_source_too_large');
      }
      declaredBytes += stats.size;
      if (declaredBytes > MAX_KNOWLEDGE_TOTAL_BYTES) {
        throw knowledgeSourceTooLarge('knowledge_source_total_too_large');
      }
      existingPaths.push(item);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }

  const loaded = [];
  let actualBytes = 0;
  for (const item of existingPaths) {
    let source;
    try {
      source = await loadKnowledgeWithinLimit(
        item,
        Math.min(MAX_KNOWLEDGE_FILE_BYTES, MAX_KNOWLEDGE_TOTAL_BYTES - actualBytes)
      );
    } catch (error) {
      if (error?.code === 'ENOENT') continue;
      throw error;
    }
    actualBytes += source.bytes;
    loaded.push({
      sourcePath: item,
      data: source.data,
      inline: false
    });
  }
  return loaded;
}

async function loadKnowledgeWithinLimit(filePath, maxBytes) {
  const handle = await fs.open(filePath, 'r');
  try {
    const stats = await handle.stat();
    if (!stats.isFile()) throw knowledgeSourceTooLarge('knowledge_source_invalid');
    if (stats.size > maxBytes) throw knowledgeSourceTooLarge('knowledge_source_too_large');

    const cachedValue = bundleCache.get(filePath);
    if (cachedValue) {
      const cached = await cachedValue;
      if (cached.bytes > maxBytes) throw knowledgeSourceTooLarge('knowledge_source_too_large');
      return cached;
    }

    const pending = (async () => {
      const buffer = Buffer.allocUnsafe(maxBytes + 1);
      let offset = 0;
      while (offset < buffer.length) {
        const { bytesRead } = await handle.read(
          buffer,
          offset,
          Math.min(KNOWLEDGE_READ_CHUNK_BYTES, buffer.length - offset),
          offset
        );
        if (bytesRead === 0) break;
        offset += bytesRead;
      }
      if (offset > maxBytes) throw knowledgeSourceTooLarge('knowledge_source_too_large');
      const data = normalizeKnowledgeBundle(JSON.parse(buffer.subarray(0, offset).toString('utf8')), {
        sourcePath: filePath
      });
      return { data, bytes: offset };
    })();
    bundleCache.set(filePath, pending);
    try {
      const loaded = await pending;
      bundleCache.set(filePath, Promise.resolve(loaded));
      return loaded;
    } catch (error) {
      if (bundleCache.get(filePath) === pending) bundleCache.delete(filePath);
      throw error;
    }
  } finally {
    await handle.close();
  }
}

function knowledgeSourceTooLarge(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

function portableSource(sourcePath) {
  const normalized = String(sourcePath || '').replaceAll(path.sep, '/');
  if (!normalized) return 'local_knowledge';
  if (normalized.startsWith('knowledge/')) return normalized;

  const marker = '/knowledge/';
  const index = normalized.indexOf(marker);
  if (index >= 0) return `knowledge/${normalized.slice(index + marker.length)}`;
  return path.posix.basename(normalized) || 'local_knowledge';
}

function stringList(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => stringValue(item)).filter(Boolean);
}

function stringValue(value) {
  return String(value ?? '').trim();
}

function titleFromQaRecord(record = {}) {
  const variant = record.question_variants?.[0] || '';
  if (variant) return variant.slice(0, 120);
  return [record.module, record.intent, record.id].filter(Boolean).join(' / ') || 'QA record';
}

function extractApiPaths(query) {
  return unique(String(query || '').match(/\/[a-z0-9{}_-]+(?:\/[a-z0-9{}_-]+)*/gi) || [])
    .map((item) => item.toLowerCase());
}

function extractHttpMethods(query) {
  return unique(String(query || '').match(/\b(?:get|post|put|patch|delete)\b/gi) || [])
    .map((item) => item.toUpperCase());
}

function extractDocUrls(query) {
  return unique(String(query || '').match(/https:\/\/[^\s)'"<>]+/gi) || [])
    .map((item) => canonicalDocMatchUrl(item.replace(/[.,;:]+$/, '')))
    .filter(Boolean);
}

function canonicalDocMatchUrl(value) {
  const normalized = normalizePublicDocumentationUrl(value);
  if (!normalized) return '';
  const url = new URL(normalized);
  url.pathname = url.pathname.replace(/^\/(?:cn|en)(?=\/|$)/u, '') || '/';
  url.search = '';
  url.hash = '';
  return `${url.origin}${url.pathname.replace(/\/+$/u, '')}`.toLowerCase();
}

function normalizeMatchText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '');
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}
