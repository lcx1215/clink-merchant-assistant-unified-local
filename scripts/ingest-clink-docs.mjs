#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  KNOWLEDGE_CHUNK_SCHEMA,
  normalizeKnowledgeBundle
} from '../services/gateway/src/agent/knowledgeChunks.mjs';

const packageRoot = path.resolve(import.meta.dirname, '..');
const docsBaseUrl = 'https://docs.clinkbill.com';
const defaultFullUrl = `${docsBaseUrl}/llms-full.txt`;
const defaultIndexUrl = `${docsBaseUrl}/llms.txt`;
const defaultOpenApiUrl = `${docsBaseUrl}/api-reference/openapi.json`;
const defaultOutput = path.join(packageRoot, 'knowledge/clink-official-docs.json');
const defaultRawOutput = path.join(packageRoot, 'knowledge/clink-official-docs.llms-full.txt');
const defaultRawMetadataOutput = path.join(
  packageRoot,
  'knowledge/clink-official-docs.llms-full.meta.json'
);

const args = parseArgs(process.argv.slice(2));
const providedSeedUrls = parseUrlList([args.seedUrl, args.seed_url, args.seedUrls, args.seed_urls, args._]);
const docsRootUrl = normalizeRootUrl(args.docsRootUrl || args.docs_root_url || deriveDocsRootUrl(providedSeedUrls) || docsBaseUrl);
const defaultSeedUrls = [docsRootUrl];
const sourceUrl = args.url || new URL('/llms-full.txt', docsRootUrl).toString();
const indexUrl = args.indexUrl || args.index_url || new URL('/llms.txt', docsRootUrl).toString();
const openApiUrl = args.openapiUrl || args.openapi_url || new URL('/api-reference/openapi.json', docsRootUrl).toString();
const outputPath = path.resolve(args.output || defaultOutput);
const rawOutputPath = path.resolve(args.rawOutput || args.raw_output || defaultRawOutput);
const rawMetadataOutputPath = path.resolve(
  args.rawMetadataOutput
    || args.raw_metadata_output
    || defaultRawMetadataOutput
);
const inputPath = args.input ? path.resolve(args.input) : '';
const indexInputPath = args.indexInput || args.index_input ? path.resolve(args.indexInput || args.index_input) : '';
const openApiInputPath = args.openapi || args.openapiInput || args.openapi_input
  ? path.resolve(args.openapi || args.openapiInput || args.openapi_input)
  : '';
const chunkSize = Number(args.chunkSize || args.chunk_size || 1800);
const ingestedAt = new Date().toISOString();

const rawFull = inputPath
  ? await fs.readFile(inputPath, 'utf8')
  : await fetchText(sourceUrl);
const rawArtifact = await writeRawSystemKnowledge({
  raw: rawFull,
  outputPath: rawOutputPath,
  metadataOutputPath: rawMetadataOutputPath,
  sourceUrl,
  ingestedAt
});
if (args.rawOnly || args.raw_only) {
  console.log(JSON.stringify({
    ok: true,
    mode: 'raw-only',
    ...rawArtifact
  }, null, 2));
  process.exit(0);
}
const rawIndex = indexInputPath
  ? await fs.readFile(indexInputPath, 'utf8')
  : await fetchText(indexUrl);
const rawOpenApi = openApiInputPath
  ? await fs.readFile(openApiInputPath, 'utf8')
  : await fetchText(openApiUrl);

const indexEntries = parseLlmsIndex(rawIndex);
const linkByTitle = buildLinkIndex(indexEntries);
const discoveredSeedUrls = discoverPrioritySeedUrls(indexEntries, docsRootUrl);
const seedUrls = unique([
  ...defaultSeedUrls,
  ...providedSeedUrls.map(normalizeDocsUrl),
  ...discoveredSeedUrls
]);
const openApi = JSON.parse(rawOpenApi);
const llmsFullSections = parseLlmsFull(rawFull);
const llmsCoverage = assertLlmsFullCoverage(indexEntries, llmsFullSections, {
  openApiUrl
});
const seedDocuments = await fetchSeedDocuments(seedUrls, {
  chunkSize,
  ingestedAt
});
const pageDocuments = llmsFullSections
  .flatMap((section) => chunkSection(section, chunkSize, ingestedAt));
const endpointDocuments = buildOpenApiDocuments(openApi, {
  sourceUrl: openApiUrl,
  linkByTitle,
  ingestedAt
});

const documents = dedupeDocuments([...seedDocuments, ...pageDocuments, ...endpointDocuments]);
const bundle = normalizeKnowledgeBundle({
  version: 2,
  source: {
    type: 'official_clink_docs_bundle',
    docs_root_url: docsRootUrl,
    seed_urls: seedUrls,
    llms_full_url: sourceUrl,
    llms_full_artifact: `knowledge/${path.basename(rawOutputPath)}`,
    llms_full_bytes: rawArtifact.bytes,
    llms_full_sha256: rawArtifact.sha256,
    llms_index_url: indexUrl,
    openapi_url: openApiUrl,
    ingested_at: ingestedAt,
    input_label: inputPath ? path.basename(inputPath) : null,
    index_input_label: indexInputPath ? path.basename(indexInputPath) : null,
    openapi_input_label: openApiInputPath ? path.basename(openApiInputPath) : null,
    api_version: openApi.info?.version || null,
    discovery_strategy: 'Seed URLs are normalized to the docs root, then the public llms index, llms-full bundle, OpenAPI spec, auto-discovered priority seed pages, and provided seed markdown pages are ingested.',
    note: 'Public official Clink docs only; no secrets, keys, tokens, cookies, or private merchant data are stored.'
  },
  index: {
    entries: indexEntries.length,
    llms_index_pages: llmsCoverage.indexPages,
    llms_full_pages: llmsCoverage.fullPages,
    llms_full_missing_pages: llmsCoverage.missingPages.length,
    endpoint_paths: Object.keys(openApi.paths || {}).length,
    seed_documents: seedDocuments.length,
    categories: summarizeCategories(documents)
  },
  documents
}, {
  sourcePath: `knowledge/${path.basename(outputPath)}`
});
normalizeLlmsFullPageChunks(bundle.documents);

await fs.mkdir(path.dirname(outputPath), { recursive: true });
await fs.writeFile(outputPath, `${JSON.stringify(bundle, null, 2)}\n`);

console.log(JSON.stringify({
  ok: true,
  source_url: sourceUrl,
  raw_output: rawOutputPath,
  raw_metadata_output: rawMetadataOutputPath,
  raw_bytes: rawArtifact.bytes,
  raw_sha256: rawArtifact.sha256,
  index_url: indexUrl,
  openapi_url: openApiUrl,
  output: outputPath,
  docs_root_url: docsRootUrl,
  seed_urls: seedUrls,
  llms_index_pages: llmsCoverage.indexPages,
  llms_full_pages: llmsCoverage.fullPages,
  llms_full_missing_pages: llmsCoverage.missingPages.length,
  seed_documents: seedDocuments.length,
  page_documents: pageDocuments.length,
  endpoint_documents: endpointDocuments.length,
  documents: bundle.documents.length
}, null, 2));

async function writeRawSystemKnowledge({
  raw,
  outputPath: rawPath,
  metadataOutputPath,
  sourceUrl: source,
  ingestedAt: timestamp
}) {
  const text = `${String(raw || '').replace(/\r\n?/gu, '\n').trim()}\n`;
  const bytes = Buffer.byteLength(text);
  const sha256 = crypto.createHash('sha256').update(text).digest('hex');
  await fs.mkdir(path.dirname(rawPath), { recursive: true });
  await fs.writeFile(rawPath, text);
  await fs.writeFile(metadataOutputPath, `${JSON.stringify({
    schema_version: 'assistant.system_knowledge_artifact.v1',
    source_url: source,
    ingested_at: timestamp,
    file: `knowledge/${path.basename(rawPath)}`,
    bytes,
    sha256
  }, null, 2)}\n`);
  return {
    source_url: source,
    output: rawPath,
    metadata_output: metadataOutputPath,
    bytes,
    sha256
  };
}

function parseArgs(argv) {
  const parsed = { _: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const item = argv[index];
    if (item.startsWith('--')) {
      const key = item.slice(2).replace(/-([a-z])/g, (_, char) => char.toUpperCase());
      const value = argv[index + 1] && !argv[index + 1].startsWith('--')
        ? argv[++index]
        : true;
      if (Object.hasOwn(parsed, key)) {
        parsed[key] = Array.isArray(parsed[key]) ? [...parsed[key], value] : [parsed[key], value];
      } else {
        parsed[key] = value;
      }
    } else {
      parsed._.push(item);
    }
  }
  return parsed;
}

function parseUrlList(values) {
  const flat = values.flatMap((value) => Array.isArray(value) ? value : [value]);
  return unique(flat
    .filter((value) => value && value !== true)
    .flatMap((value) => String(value).split(/[\s,]+/))
    .map((value) => value.trim())
    .filter((value) => /^https?:\/\//i.test(value))
    .map(normalizeDocsUrl));
}

function deriveDocsRootUrl(seedUrlValues) {
  const first = seedUrlValues.find(Boolean);
  if (!first) return '';
  try {
    return new URL(first).origin;
  } catch {
    return '';
  }
}

function normalizeRootUrl(value) {
  try {
    return new URL('/', value).toString().replace(/\/$/, '');
  } catch {
    return docsBaseUrl;
  }
}

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`fetch_failed_${response.status}_${url}`);
  }
  return response.text();
}

async function fetchOptionalText(url) {
  const response = await fetch(url);
  if (!response.ok) return '';
  return response.text();
}

async function fetchSeedDocuments(urls, { chunkSize: chunkSizeValue, ingestedAt: ingestedAtValue }) {
  const docs = [];
  for (const seedUrl of urls) {
    const markdownUrl = markdownUrlFor(seedUrl);
    const raw = await fetchOptionalText(markdownUrl);
    if (!raw.trim()) continue;
    docs.push(...chunkMarkdownPage({
      raw,
      canonicalUrl: canonicalSeedUrl(seedUrl),
      markdownUrl,
      chunkSize: chunkSizeValue,
      ingestedAt: ingestedAtValue
    }));
  }
  return docs;
}

function markdownUrlFor(seedUrl) {
  const url = new URL(seedUrl);
  const pathname = url.pathname.replace(/\/+$/, '');
  if (!pathname || pathname === '/') return new URL('/index.md', url.origin).toString();
  if (pathname.endsWith('.md')) return url.toString();
  return new URL(`${pathname}.md`, url.origin).toString();
}

function canonicalSeedUrl(seedUrl) {
  const url = new URL(seedUrl);
  const pathname = url.pathname.replace(/\/+$/, '');
  if (!pathname || pathname === '/' || pathname === '/index' || pathname === '/index.md') return url.origin;
  return new URL(pathname.replace(/\.md$/, ''), url.origin).toString();
}

function chunkMarkdownPage({ raw, canonicalUrl, markdownUrl, chunkSize: chunkSizeValue, ingestedAt }) {
  const title = extractMarkdownTitle(raw) || titleFromUrl(canonicalUrl);
  const content = cleanContent(raw);
  const category = classifyCategory(title, content, canonicalUrl);
  const summary = summarizeContent(content);
  const chunks = splitContent(content, chunkSizeValue);
  const slug = slugify(urlPath(canonicalUrl) || 'index');

  return chunks.map((chunk, index) => {
    const keywords = buildKeywords(title, `${summary} ${chunk}`, canonicalUrl);
    return {
      id: `docs-${slug}-${index + 1}`,
      title,
      category,
      tags: buildTags(title, chunk, canonicalUrl, category),
      keywords,
      url: canonicalUrl,
      markdown_url: markdownUrl,
      source: 'official_clink_docs',
      source_kind: 'seed-markdown',
      environment: classifyEnvironment(chunk),
      sensitivity: classifySensitivity(title, chunk),
      summary,
      canonical_question: canonicalQuestion(title, category),
      evidence: buildEvidence(chunk),
      content: chunk,
      last_verified_at: ingestedAt
    };
  });
}

function extractMarkdownTitle(raw) {
  return String(raw || '').match(/^#\s+(.+?)\s*$/m)?.[1]?.trim() || '';
}

function titleFromUrl(seedUrl) {
  const pathname = urlPath(seedUrl);
  if (!pathname) return 'Clink Documentation';
  return pathname.split('/').pop().replace(/[-_]+/g, ' ');
}

function parseLlmsIndex(raw) {
  const entries = [];
  for (const line of String(raw || '').split(/\r?\n/)) {
    const match = line.match(/^-\s+\[([^\]]+)\]\((https?:\/\/[^)]+)\):?\s*(.*)$/);
    if (!match) continue;
    const title = match[1].trim();
    const url = normalizeDocsUrl(match[2].trim());
    const summary = sanitizeText(match[3] || '');
    entries.push({
      title,
      url,
      summary,
      category: classifyCategory(title, summary, url),
      keywords: buildKeywords(title, summary, url)
    });
  }
  return entries;
}

function buildLinkIndex(entries) {
  const byTitle = new Map();
  for (const entry of entries) {
    const keys = [
      normalizeLookupKey(entry.title),
      normalizeLookupKey(entry.summary),
      normalizeLookupKey(path.basename(new URL(entry.url).pathname).replace(/\.md$/, ''))
    ].filter(Boolean);
    for (const key of keys) {
      if (!byTitle.has(key)) byTitle.set(key, entry.url);
    }
  }
  return byTitle;
}

function discoverPrioritySeedUrls(entries, rootUrl) {
  const priorityPatterns = [
    /\/api-reference\/SDK$/i,
    /\/api-reference\/javascript_sdk$/i,
    /\/api-reference\/clink_cli$/i
  ];
  const discovered = entries
    .map((entry) => normalizeDocsUrl(entry.url))
    .filter((url) => priorityPatterns.some((pattern) => pattern.test(url)));
  return unique([rootUrl, ...discovered]);
}

function parseLlmsFull(raw) {
  const sections = [];
  const lines = String(raw || '').split(/\r?\n/);
  let current = null;

  for (const line of lines) {
    const heading = line.match(/^#\s+(.+?)\s*$/);
    if (heading) {
      if (current) sections.push(current);
      current = {
        title: heading[1].trim(),
        url: '',
        body: []
      };
      continue;
    }

    if (!current) continue;
    const source = line.match(/^Source:\s*(https?:\/\/\S+)\s*$/i);
    if (source) {
      current.url = normalizeDocsUrl(source[1]);
      continue;
    }
    current.body.push(line);
  }
  if (current) sections.push(current);
  return sections
    .map((section) => ({
      ...section,
      content: cleanContent(section.body.join('\n'))
    }))
    .filter((section) => section.title && section.url && section.content);
}

function assertLlmsFullCoverage(entries, sections, { openApiUrl: openApiSourceUrl }) {
  const separatelyIngested = new Set([normalizeDocsUrl(openApiSourceUrl)]);
  const indexUrls = unique(entries
    .map((entry) => normalizeDocsUrl(entry.url))
    .filter((url) => !separatelyIngested.has(url)));
  const fullUrls = unique(sections.map((section) => normalizeDocsUrl(section.url)));
  const fullUrlSet = new Set(fullUrls);
  const missingPages = indexUrls.filter((url) => !fullUrlSet.has(url));

  if (missingPages.length > 0) {
    throw new Error(`llms_full_missing_index_pages:${missingPages.join(',')}`);
  }

  return {
    indexPages: indexUrls.length,
    fullPages: fullUrls.length,
    missingPages
  };
}

function chunkSection(section, chunkSizeValue, ingestedAtValue) {
  const category = classifyCategory(section.title, section.content, section.url);
  const summary = summarizeContent(section.content);
  const chunks = splitContent(section.content, chunkSizeValue);
  const canonicalId = `docs-${slugify(urlPath(section.url) || section.title)}`;

  return chunks.map((content, index) => {
    const keywords = buildKeywords(section.title, `${summary} ${content}`, section.url);
    return {
      id: `${canonicalId}-${index + 1}`,
      canonical_id: canonicalId,
      chunk_schema_version: KNOWLEDGE_CHUNK_SCHEMA,
      chunk_index: index + 1,
      chunk_count: chunks.length,
      title: section.title,
      category,
      tags: buildTags(section.title, content, section.url, category),
      keywords,
      url: section.url,
      source: 'official_clink_docs',
      source_kind: 'llms-full',
      environment: classifyEnvironment(content),
      sensitivity: classifySensitivity(section.title, content),
      summary,
      canonical_question: canonicalQuestion(section.title, category),
      evidence: buildEvidence(content),
      content,
      last_verified_at: ingestedAtValue
    };
  });
}

function normalizeLlmsFullPageChunks(documents = []) {
  const groups = new Map();
  for (const document of documents) {
    if (document.source_kind !== 'llms-full' || !document.canonical_id) continue;
    const group = groups.get(document.canonical_id) || [];
    group.push(document);
    groups.set(document.canonical_id, group);
  }
  for (const group of groups.values()) {
    group.forEach((document, index) => {
      document.chunk_index = index + 1;
      document.chunk_count = group.length;
    });
  }
}

function splitContent(content, chunkSizeValue) {
  const paragraphs = String(content || '').split(/\n{2,}/).map((item) => item.trim()).filter(Boolean);
  const chunks = [];
  let current = '';

  for (const paragraph of paragraphs) {
    if (current && `${current}\n\n${paragraph}`.length > chunkSizeValue) {
      chunks.push(current);
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function buildOpenApiDocuments(spec, { sourceUrl, linkByTitle: titleIndex, ingestedAt: ingestedAtValue }) {
  const docs = [];
  for (const [apiPath, operations] of Object.entries(spec.paths || {})) {
    for (const [method, operation] of Object.entries(operations || {})) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(method)) continue;
      const summary = sanitizeText(operation.summary || operation.operationId || `${method.toUpperCase()} ${apiPath}`);
      const description = sanitizeText(operation.description || '');
      const title = `${method.toUpperCase()} ${apiPath}${summary ? ` - ${summary}` : ''}`;
      const operationUrl = resolveOperationUrl({ operation, summary, apiPath, titleIndex }) || sourceUrl;
      const requestSchemas = schemaNamesFromRequestBody(operation.requestBody);
      const responseSchemas = schemaNamesFromResponses(operation.responses);
      const parameters = (operation.parameters || [])
        .map((param) => resolveReferenceObject(param, spec))
        .filter((param) => param?.name)
        .map((param) => `${param.name}${param.required ? ' (required)' : ''}`)
        .slice(0, 16);
      const operationId = `openapi-${method}-${slugify(apiPath)}`;
      const baseContent = [
        `HTTP method: ${method.toUpperCase()}`,
        `Path: ${apiPath}`,
        operation.operationId ? `Operation id: ${operation.operationId}` : '',
        summary ? `Summary: ${summary}` : '',
        description ? `Description: ${description}` : '',
        parameters.length ? `Parameters: ${parameters.join(', ')}` : '',
        requestSchemas.length ? `Request schemas: ${requestSchemas.join(', ')}` : '',
        responseSchemas.length ? `Response schemas: ${responseSchemas.join(', ')}` : '',
        'Auth boundary: server-side calls must keep Secret API keys in backend environment or a secret manager; never send them to browser code, chat, logs, or exports.',
        'Execution boundary: this customer-support agent may explain and validate this API, but default runtime must not execute payment, refund, subscription, product, webhook, or secret-write mutations.'
      ].filter(Boolean).join('\n');
      const category = classifyCategory(title, `${description} ${apiPath}`, operationUrl);
      const keywords = buildKeywords(
        title,
        `${description} ${requestSchemas.join(' ')} ${responseSchemas.join(' ')}`,
        apiPath
      );
      const searchConcepts = openApiSearchConcepts(method, apiPath);
      const shared = {
        canonical_id: operationId,
        title,
        category,
        tags: buildTags(title, baseContent, operationUrl, category),
        keywords,
        ...(searchConcepts.length > 0 ? { search_concepts: searchConcepts } : {}),
        url: operationUrl,
        source: 'official_clink_docs',
        source_kind: 'openapi',
        method: method.toUpperCase(),
        path: apiPath,
        operation_id: operation.operationId || null,
        environment: classifyEnvironment(baseContent),
        sensitivity: classifySensitivity(title, baseContent),
        summary: summary || description || `Clink API endpoint ${method.toUpperCase()} ${apiPath}`,
        canonical_question: `How do I use ${method.toUpperCase()} ${apiPath}?`,
        last_verified_at: ingestedAtValue
      };
      const sections = [
        {
          id: operationId,
          title,
          section: 'overview',
          content: baseContent
        },
        {
          id: `${operationId}-request`,
          title: `${title} - Request`,
          section: 'request',
          content: buildOpenApiRequestContent(operation, spec)
        },
        {
          id: `${operationId}-response`,
          title: `${title} - Response`,
          section: 'response',
          content: buildOpenApiResponseContent(operation, spec)
        },
        {
          id: `${operationId}-examples`,
          title: `${title} - Examples`,
          section: 'examples',
          content: buildOpenApiExamplesContent(operation)
        }
      ].filter((section) => section.content);

      for (const section of sections) {
        docs.push({
          ...shared,
          id: section.id,
          title: section.title,
          heading_path: [title, section.section],
          openapi_section: section.section,
          evidence: buildEvidence(section.content),
          content: section.content
        });
      }
    }
  }
  return docs;
}

function openApiSearchConcepts(method, apiPath) {
  const operation = `${String(method).toUpperCase()} ${apiPath}`;
  return {
    'POST /refund': ['退款'],
    'POST /webhook/endpoints': ['创建 Webhook']
  }[operation] || [];
}

function buildOpenApiRequestContent(operation, spec) {
  const lines = ['Request details:'];
  for (const input of operation.parameters || []) {
    const parameter = resolveReferenceObject(input, spec);
    if (!parameter?.name) continue;
    const schema = resolveSchema(parameter.schema, spec);
    lines.push(formatSchemaLine({
      path: `${parameter.in || 'parameter'}.${parameter.name}`,
      schema,
      required: Boolean(parameter.required)
    }));
  }

  for (const [mediaType, media] of Object.entries(operation.requestBody?.content || {})) {
    lines.push(`Request body (${mediaType})${operation.requestBody?.required ? ' (required)' : ''}:`);
    lines.push(...describeSchema(media.schema, spec, {
      prefix: 'body',
      required: Boolean(operation.requestBody?.required)
    }));
  }
  return lines.length > 1 ? lines.filter(Boolean).join('\n') : '';
}

function buildOpenApiResponseContent(operation, spec) {
  const lines = ['Response details:'];
  for (const [status, response] of Object.entries(operation.responses || {})) {
    lines.push(`Status ${status}: ${sanitizeText(response.description || '') || 'Response'}`);
    for (const [mediaType, media] of Object.entries(response.content || {})) {
      lines.push(`Response body (${mediaType}):`);
      lines.push(...describeSchema(media.schema, spec, {
        prefix: 'body',
        required: false
      }));
    }
  }
  return lines.length > 1 ? lines.filter(Boolean).join('\n') : '';
}

function buildOpenApiExamplesContent(operation) {
  const examples = [];
  collectExamples(operation.requestBody?.content, 'Request', examples);
  for (const [status, response] of Object.entries(operation.responses || {})) {
    collectExamples(response.content, `Response ${status}`, examples);
  }
  if (examples.length === 0) return '';
  return ['Examples:', ...examples.slice(0, 12)].join('\n');
}

function describeSchema(schema, spec, {
  prefix,
  required
}, state = {
  depth: 0,
  fields: 0,
  seen: new Set()
}) {
  if (!schema || state.depth > 4 || state.fields >= 80) return [];
  const reference = schema.$ref || '';
  if (reference && state.seen.has(reference)) return [`${prefix}: circular reference ${reference}`];
  const nextSeen = new Set(state.seen);
  if (reference) nextSeen.add(reference);
  const resolved = resolveSchema(schema, spec);
  const lines = [];
  const properties = resolved?.properties || {};
  const requiredFields = new Set(resolved?.required || []);

  if (Object.keys(properties).length === 0) {
    state.fields += 1;
    return [formatSchemaLine({
      path: prefix,
      schema: resolved,
      required
    })];
  }

  for (const [name, property] of Object.entries(properties)) {
    if (state.fields >= 80) break;
    state.fields += 1;
    const fieldPath = `${prefix}.${name}`;
    const resolvedProperty = resolveSchema(property, spec);
    lines.push(formatSchemaLine({
      path: fieldPath,
      schema: resolvedProperty,
      required: requiredFields.has(name)
    }));
    lines.push(...describeSchema(property, spec, {
      prefix: fieldPath,
      required: requiredFields.has(name)
    }, {
      depth: state.depth + 1,
      fields: state.fields,
      seen: nextSeen
    }));
  }
  return unique(lines.filter(Boolean));
}

function resolveSchema(schema, spec) {
  if (!schema?.$ref) return schema || {};
  const parts = String(schema.$ref)
    .replace(/^#\//, '')
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
  let current = spec;
  for (const part of parts) current = current?.[part];
  return current || schema;
}

function resolveReferenceObject(value, spec) {
  if (!value?.$ref) return value || {};
  const parts = String(value.$ref)
    .replace(/^#\//, '')
    .split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'));
  let current = spec;
  for (const part of parts) current = current?.[part];
  return current || value;
}

function formatSchemaLine({
  path,
  schema = {},
  required
}) {
  const type = schema.type
    || (schema.properties ? 'object' : '')
    || (schema.items ? 'array' : '')
    || 'unknown';
  const enumText = Array.isArray(schema.enum) && schema.enum.length > 0
    ? ` enum=${schema.enum.slice(0, 12).join('|')}`
    : '';
  const itemType = schema.items
    ? ` items=${resolveSchemaType(schema.items)}`
    : '';
  const description = sanitizeText(schema.description || '').slice(0, 240);
  return `${path}: ${type}${required ? ' required' : ''}${enumText}${itemType}${description ? ` - ${description}` : ''}`;
}

function resolveSchemaType(schema = {}) {
  if (schema.type) return schema.type;
  if (schema.$ref) return schema.$ref.split('/').pop();
  return 'unknown';
}

function collectExamples(content = {}, label, out) {
  for (const [mediaType, media] of Object.entries(content || {})) {
    if (media.example !== undefined) {
      out.push(`${label} (${mediaType}): ${sanitizeText(JSON.stringify(media.example)).slice(0, 800)}`);
    }
    for (const [name, example] of Object.entries(media.examples || {})) {
      const value = example?.value ?? example;
      out.push(`${label} ${name} (${mediaType}): ${sanitizeText(JSON.stringify(value)).slice(0, 800)}`);
    }
  }
}

function resolveOperationUrl({ operation, summary, apiPath, titleIndex }) {
  const keys = [
    operation.summary,
    operation.operationId,
    summary,
    apiPath.split('/').filter(Boolean).join('-')
  ].map(normalizeLookupKey).filter(Boolean);
  for (const key of keys) {
    if (titleIndex.has(key)) return titleIndex.get(key);
  }
  return '';
}

function schemaNamesFromRequestBody(requestBody = {}) {
  const schemas = [];
  for (const mediaType of Object.values(requestBody.content || {})) {
    collectSchemaNames(mediaType.schema, schemas);
  }
  return unique(schemas);
}

function schemaNamesFromResponses(responses = {}) {
  const schemas = [];
  for (const response of Object.values(responses || {})) {
    for (const mediaType of Object.values(response.content || {})) {
      collectSchemaNames(mediaType.schema, schemas);
    }
  }
  return unique(schemas).slice(0, 20);
}

function collectSchemaNames(schema, out) {
  if (!schema || typeof schema !== 'object') return;
  if (schema.$ref) out.push(schema.$ref.split('/').pop());
  if (schema.items) collectSchemaNames(schema.items, out);
  for (const nested of Object.values(schema.properties || {})) collectSchemaNames(nested, out);
  for (const nested of schema.oneOf || []) collectSchemaNames(nested, out);
  for (const nested of schema.anyOf || []) collectSchemaNames(nested, out);
  for (const nested of schema.allOf || []) collectSchemaNames(nested, out);
}

function cleanContent(value) {
  return sanitizeText(String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?|\n?```/g, ' '))
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`]+/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n'));
}

function sanitizeText(value) {
  return String(value || '')
    .replace(/(?:sk|pk|rk|whsec)_[A-Za-z0-9_-]{8,}/gi, (match) => `${match.split('_')[0]}_<redacted>`)
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer <redacted>')
    .replace(/(api[_-]?key|token|secret|password|otp)=([A-Za-z0-9._-]+)/gi, '$1=<redacted>')
    .replace(/\r/g, '')
    .trim();
}

function classifyCategory(title, content, sourceUrlValue = '') {
  const sourcePath = urlPath(sourceUrlValue).toLowerCase();
  if (!sourcePath || sourcePath === 'index') return 'quickstart';
  if (sourcePath.includes('clink_cli') || /\bclink cli\b/i.test(title)) return 'cli';
  const tests = [
    ['webhook', ['webhook', 'x-clink-signature', 'customer.verify', 'dispute']],
    ['cli', ['clink cli', 'clink-cli', 'command line']],
    ['sdk', ['typescript sdk', 'javascript sdk', '@clink-ai', 'publishable key']],
    ['agent_payment_session', ['agent payment', 'payment-session', '/order/payment-session']],
    ['refund', ['refund', 'chargeback']],
    ['subscription', ['subscription', 'invoice', 'test clock']],
    ['catalog', ['product', 'price', 'coupon', 'promotion code']],
    ['checkout', ['checkout', 'hostedpage', 'elements', 'billing/session']],
    ['payment', ['/payment', 'payment instrument', 'direct payment', 'wallet', 'qrcode']],
    ['finance', ['balance', 'payout', 'incoming', 'available']],
    ['account', ['merchant', 'user', 'api key', 'developers']],
    ['integration', ['integration', 'integrate', '接入']],
    ['quickstart', ['quickstart', 'integration guide', 'introduction']]
  ];
  const titleAndPath = `${title} ${sourcePath}`.toLowerCase();
  const directCategory = tests.find(([, terms]) => (
    terms.some((term) => titleAndPath.includes(term))
  ))?.[0];
  if (directCategory) return directCategory;

  const contentText = String(content || '').toLowerCase();
  return tests.find(([, terms]) => (
    terms.some((term) => contentText.includes(term))
  ))?.[0] || 'api_reference';
}

function classifyEnvironment(content) {
  const text = String(content || '').toLowerCase();
  const environments = [];
  if (text.includes('sandbox') || text.includes('test environment') || text.includes('uat-api')) environments.push('sandbox');
  if (text.includes('production') || text.includes('live key') || text.includes('api.clinkbill.com')) environments.push('production');
  return environments.length ? environments : ['not_environment_specific'];
}

function classifySensitivity(title, content) {
  const text = `${title} ${content}`.toLowerCase();
  if (/secret key|api key|webhook signing|x-api-key|refund|payment|subscription|production|customer-api-key/.test(text)) {
    return 'high';
  }
  if (/checkout|invoice|order|payout|balance|portal|customer/.test(text)) return 'medium';
  return 'low';
}

function buildTags(title, content, sourceUrlValue, category) {
  const text = `${title} ${content} ${sourceUrlValue}`.toLowerCase();
  const tags = new Set(['clink_official_docs', category]);
  const keywordTags = [
    ['webhook', ['webhook', 'signature', 'x-clink-signature', 'x-clink-timestamp', 'hmac']],
    ['checkout', ['checkout', 'session', 'hosted', 'elements']],
    ['agent_payment', ['payment-session', 'agent payment', 'customer.verify']],
    ['api_key', ['api key', 'secret key', 'initialize key', 'x-api-key', 'developers']],
    ['balance', ['balance', 'incoming', 'available', 'payout']],
    ['refund', ['refund', 'chargeback']],
    ['subscription', ['subscription', 'invoice', 'test clock']],
    ['payment', ['payment instrument', '/payment', 'wallet', 'qrcode']],
    ['order', ['order', 'merchantreferenceid']],
    ['catalog', ['product', 'price', 'coupon', 'promotion code']],
    ['sdk', ['sdk', '@clink-ai', 'publishable key']],
    ['cli', ['clink-cli', 'command line', 'wallet']],
    ['go_live', ['production', 'sandbox', 'test environment', 'go live']],
    ['docs_qa', ['api reference', 'guide', 'quickstart', 'integration']]
  ];
  for (const [tag, terms] of keywordTags) {
    if (terms.some((term) => text.includes(term))) tags.add(tag);
  }
  return [...tags].sort();
}

function buildKeywords(title, content, sourceUrlValue) {
  const text = `${title} ${content} ${sourceUrlValue}`;
  const words = text
    .split(/[^A-Za-z0-9_.-]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 2 && token.length < 48);
  const domainTerms = [
    'checkout', 'session', 'subscription', 'invoice', 'refund', 'order',
    'webhook', 'signature', 'HMAC', 'X-Clink-Timestamp', 'X-Clink-Signature',
    'Secret Key', 'publishable key', 'sandbox', 'production', 'product',
    'price', 'coupon', 'promotion code', 'test clock', 'customer.verify',
    'merchantReferenceId', 'sessionId', 'payment instrument'
  ];
  return unique([...domainTerms.filter((term) => text.toLowerCase().includes(term.toLowerCase())), ...words]).slice(0, 40);
}

function summarizeContent(content) {
  const first = String(content || '')
    .split(/\n{2,}|\n##\s+/)
    .map((item) => item.replace(/\s+/g, ' ').trim())
    .find(Boolean);
  return first ? first.slice(0, 280) : '';
}

function buildEvidence(content) {
  return String(content || '')
    .split(/\n{2,}/)
    .map((item) => item.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 3)
    .map((text) => text.slice(0, 260));
}

function canonicalQuestion(title, category) {
  const byCategory = {
    webhook: `How should I verify and handle ${title} webhooks?`,
    checkout: `How do I create or inspect ${title}?`,
    refund: `How should I handle ${title} safely?`,
    subscription: `How do subscriptions or invoices work for ${title}?`,
    sdk: `How should I use ${title} without exposing keys?`,
    cli: `How should I use ${title} safely?`,
    integration: `How should I integrate Clink using ${title}?`
  };
  return byCategory[category] || `What does the Clink documentation say about ${title}?`;
}

function dedupeDocuments(documents) {
  const seen = new Set();
  const out = [];
  for (const doc of documents) {
    if (seen.has(doc.id)) continue;
    seen.add(doc.id);
    out.push(doc);
  }
  return out;
}

function summarizeCategories(documents) {
  const counts = {};
  for (const doc of documents) {
    counts[doc.category] = (counts[doc.category] || 0) + 1;
  }
  return counts;
}

function normalizeDocsUrl(value) {
  return String(value || '').replace(/\.md(?=$|#|\?)/, '').replace(/\/$/, '');
}

function normalizeLookupKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function urlPath(value) {
  try {
    return new URL(value).pathname.replace(/^\//, '').replace(/\.md$/, '');
  } catch {
    return '';
  }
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
