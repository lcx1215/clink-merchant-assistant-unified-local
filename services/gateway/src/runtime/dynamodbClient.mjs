import {
  BatchWriteItemCommand,
  CreateTableCommand,
  DescribeTableCommand,
  DescribeTimeToLiveCommand,
  DynamoDBClient,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
  ResourceInUseException,
  ResourceNotFoundException,
  ScanCommand,
  TransactWriteItemsCommand,
  UpdateItemCommand
} from '@aws-sdk/client-dynamodb';
import { randomUUID } from 'node:crypto';
import { isLoopbackHostname, isSecureEndpoint } from '../security/secureEndpoint.mjs';

const RUNTIME_HEALTHCHECK_PK = '__healthcheck__#runtime';
const RUNTIME_HEALTHCHECK_PUT_SK = 'probe#put';
const RUNTIME_HEALTHCHECK_TRANSACTION_SK = 'probe#transaction';
const RUNTIME_HEALTHCHECK_UPDATE_SK = 'probe#update';
const RUNTIME_HEALTHCHECK_TRANSACTION_MAX_ATTEMPTS = 3;
const RUNTIME_HEALTHCHECK_TRANSACTION_BASE_DELAY_MS = 15;
const BATCH_DELETE_MAX_ATTEMPTS = 5;
const BATCH_DELETE_BASE_DELAY_MS = 25;
const BATCH_DELETE_MAX_DELAY_MS = 250;

export function normalizeDynamoDbConfig(input = {}, env = process.env) {
  const endpoint = text(input.endpoint || env.DYNAMODB_ENDPOINT || env.AWS_DYNAMODB_ENDPOINT || '');
  if (endpoint) {
    const validationUrl = endpoint.includes('://') ? endpoint : `http://${endpoint}`;
    if (!isSecureEndpoint(validationUrl)) {
      throw dynamoStoreError('dynamodb_endpoint_invalid');
    }
  }
  const region = text(input.region || env.DYNAMODB_REGION || env.AWS_REGION || env.AWS_DEFAULT_REGION || 'us-east-1');
  const runtimeTable = text(
    input.runtimeTable ||
      input.runtime_table ||
      input.tableName ||
      env.DYNAMODB_RUNTIME_TABLE ||
      env.ASSISTANT_DYNAMODB_RUNTIME_TABLE ||
      ''
  );
  const accessKeyId = text(input.accessKeyId || input.access_key_id || env.DYNAMODB_ACCESS_KEY_ID || env.AWS_ACCESS_KEY_ID || '');
  const secretAccessKey = text(input.secretAccessKey || input.secret_access_key || env.DYNAMODB_SECRET_ACCESS_KEY || env.AWS_SECRET_ACCESS_KEY || '');
  const sessionToken = text(input.sessionToken || input.session_token || env.DYNAMODB_SESSION_TOKEN || env.AWS_SESSION_TOKEN || '');
  const retentionDaysRaw = String(input.retentionDays ?? env.DYNAMODB_RETENTION_DAYS ?? '').trim();
  const retentionDays = /^\d+$/u.test(retentionDaysRaw)
    ? Number(retentionDaysRaw)
    : null;
  const local = isLocalDynamoEndpoint(endpoint);

  return {
    endpoint,
    region,
    runtimeTable,
    retentionDays,
    retentionDaysConfigured: Boolean(retentionDaysRaw),
    accessKeyId,
    secretAccessKey,
    sessionToken,
    local
  };
}

export function createDynamoDbClient(config = {}) {
  const normalized = normalizeDynamoDbConfig(config, {});
  const credentials = normalized.accessKeyId && normalized.secretAccessKey
    ? {
        accessKeyId: normalized.accessKeyId,
        secretAccessKey: normalized.secretAccessKey,
        ...(normalized.sessionToken ? { sessionToken: normalized.sessionToken } : {})
      }
    : normalized.local
      ? {
          accessKeyId: 'local',
          secretAccessKey: 'local'
        }
      : undefined;

  return new DynamoDBClient({
    region: normalized.region,
    ...(normalized.endpoint ? { endpoint: normalized.endpoint } : {}),
    ...(credentials ? { credentials } : {})
  });
}

export async function ensureRuntimeTable({ client, tableName, allowCreate = false }) {
  if (!tableName) throw dynamoStoreError('dynamodb_runtime_table_not_configured');
  return ensureTable({
    allowCreate,
    client,
    tableName,
    attributeDefinitions: [
      { AttributeName: 'pk', AttributeType: 'S' },
      { AttributeName: 'sk', AttributeType: 'S' }
    ],
    keySchema: [
      { AttributeName: 'pk', KeyType: 'HASH' },
      { AttributeName: 'sk', KeyType: 'RANGE' }
    ]
  });
}

export async function assertRuntimeTableReady({
  client,
  tableName,
  ttlAttribute = '',
  now = Date.now(),
  probeId = randomUUID(),
  transactionConflictRetry = {}
}) {
  if (!tableName) throw dynamoStoreError('dynamodb_runtime_table_not_configured');

  let result;
  try {
    result = await client.send(new DescribeTableCommand({ TableName: tableName }));
  } catch {
    throw dynamoStoreError('dynamodb_runtime_table_error');
  }

  const table = result?.Table;
  const keySchema = Array.isArray(table?.KeySchema) ? table.KeySchema : [];
  const attributeDefinitions = Array.isArray(table?.AttributeDefinitions)
    ? table.AttributeDefinitions
    : [];
  const keyTypes = new Map(keySchema.map(key => [key?.AttributeName, key?.KeyType]));
  const attributeTypes = new Map(
    attributeDefinitions.map(attribute => [attribute?.AttributeName, attribute?.AttributeType])
  );

  if (table?.TableStatus !== 'ACTIVE') {
    throw dynamoStoreError('dynamodb_runtime_table_not_ready');
  }
  if (
    keySchema.length !== 2
    || keyTypes.get('pk') !== 'HASH'
    || keyTypes.get('sk') !== 'RANGE'
    || attributeTypes.get('pk') !== 'S'
    || attributeTypes.get('sk') !== 'S'
  ) {
    throw dynamoStoreError('dynamodb_runtime_table_schema_invalid');
  }

  if (ttlAttribute) {
    let ttlDescription;
    try {
      ttlDescription = await client.send(new DescribeTimeToLiveCommand({ TableName: tableName }));
    } catch {
      throw dynamoStoreError('dynamodb_runtime_ttl_unavailable');
    }
    const ttl = ttlDescription?.TimeToLiveDescription;
    if (ttl?.TimeToLiveStatus !== 'ENABLED' || ttl?.AttributeName !== ttlAttribute) {
      throw dynamoStoreError('dynamodb_runtime_ttl_not_enabled');
    }
  }

  const updatedAt = Math.floor(Number(now) || Date.now());
  const normalizedProbeId = String(probeId || randomUUID()).trim();
  const partitionKey = { S: RUNTIME_HEALTHCHECK_PK };
  const putSortKey = { S: RUNTIME_HEALTHCHECK_PUT_SK };
  const transactionSortKey = { S: RUNTIME_HEALTHCHECK_TRANSACTION_SK };
  const updateSortKey = { S: RUNTIME_HEALTHCHECK_UPDATE_SK };
  const probeItem = (sk) => ({
    pk: partitionKey,
    sk,
    entity_type: { S: 'runtime_healthcheck' },
    probe_id: { S: normalizedProbeId },
    updated_at: { N: String(updatedAt) }
  });

  try {
    await client.send(new PutItemCommand({
      TableName: tableName,
      Item: probeItem(putSortKey)
    }));
    await sendRuntimeHealthcheckTransaction({
      client,
      input: {
        TransactItems: [{
          Put: {
            TableName: tableName,
            Item: probeItem(transactionSortKey)
          }
        }]
      },
      retry: transactionConflictRetry
    });
    await client.send(new UpdateItemCommand({
      TableName: tableName,
      Key: {
        pk: partitionKey,
        sk: updateSortKey
      },
      UpdateExpression: 'SET entity_type = :entity_type, probe_id = :probe_id, updated_at = :updated_at',
      ExpressionAttributeValues: {
        ':entity_type': { S: 'runtime_healthcheck' },
        ':probe_id': { S: normalizedProbeId },
        ':updated_at': { N: String(updatedAt) }
      }
    }));

    const readResult = await client.send(new GetItemCommand({
      TableName: tableName,
      Key: {
        pk: partitionKey,
        sk: putSortKey
      },
      ConsistentRead: true
    }));
    if (readResult?.Item?.entity_type?.S !== 'runtime_healthcheck') {
      throw dynamoStoreError('dynamodb_runtime_table_probe_invalid');
    }

    const queryResult = await client.send(new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: 'pk = :pk',
      ExpressionAttributeValues: {
        ':pk': partitionKey
      },
      ProjectionExpression: 'pk, sk, entity_type',
      ConsistentRead: true
    }));
    const sortKeys = new Set((queryResult.Items || []).map(item => item?.sk?.S));
    if (
      !sortKeys.has(RUNTIME_HEALTHCHECK_PUT_SK)
      || !sortKeys.has(RUNTIME_HEALTHCHECK_TRANSACTION_SK)
      || !sortKeys.has(RUNTIME_HEALTHCHECK_UPDATE_SK)
    ) {
      throw dynamoStoreError('dynamodb_runtime_table_probe_invalid');
    }
  } catch (error) {
    if (String(error?.code || '').startsWith('dynamodb_runtime_table_')) {
      throw error;
    }
    throw dynamoStoreError('dynamodb_runtime_table_error');
  }

  return {
    table: tableName,
    status: table.TableStatus,
    persistence_probe: 'ok'
  };
}

async function sendRuntimeHealthcheckTransaction({
  client,
  input,
  retry = {}
}) {
  const maxAttempts = normalizeRetryNumber(
    retry.maxAttempts,
    RUNTIME_HEALTHCHECK_TRANSACTION_MAX_ATTEMPTS,
    1,
    5
  );
  const baseDelayMs = normalizeRetryNumber(
    retry.baseDelayMs,
    RUNTIME_HEALTHCHECK_TRANSACTION_BASE_DELAY_MS,
    0,
    1_000
  );
  const sleep = typeof retry.sleep === 'function'
    ? retry.sleep
    : (delayMs) => new Promise(resolve => setTimeout(resolve, delayMs));
  const random = typeof retry.random === 'function' ? retry.random : Math.random;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await client.send(new TransactWriteItemsCommand(input));
    } catch (error) {
      if (!isDynamoDbTransactionConflict(error) || attempt >= maxAttempts) {
        throw error;
      }
      const exponentialDelay = baseDelayMs * (2 ** (attempt - 1));
      const randomValue = Math.min(1, Math.max(0, Number(random()) || 0));
      const jitter = Math.floor(exponentialDelay * 0.25 * randomValue);
      await sleep(exponentialDelay + jitter);
    }
  }
}

function isDynamoDbTransactionConflict(error) {
  const name = String(error?.name || error?.code || error?.Code || '').trim();
  if (name === 'TransactionConflictException') {
    return true;
  }
  if (name !== 'TransactionCanceledException') {
    return false;
  }
  const reasons = Array.isArray(error?.CancellationReasons)
    ? error.CancellationReasons
    : Array.isArray(error?.cancellationReasons)
      ? error.cancellationReasons
      : [];
  return reasons.some(reason => (
    String(reason?.Code || reason?.code || '').trim() === 'TransactionConflict'
  )) || String(error?.message || '').includes('TransactionConflict');
}

function normalizeRetryNumber(value, fallback, minimum, maximum) {
  const numeric = Number(value);
  const normalized = Number.isFinite(numeric) ? Math.floor(numeric) : fallback;
  return Math.min(maximum, Math.max(minimum, normalized));
}

export function createDynamoDbRuntimeReadiness({
  client,
  tableName,
  ttlAttribute = '',
  cacheMs = 30_000,
  now = () => Date.now()
}) {
  let readinessPromise = null;
  let readinessResult = null;
  let readinessValidUntil = 0;

  return async function ready() {
    const currentTime = Math.floor(Number(now()) || Date.now());
    if (readinessResult && currentTime < readinessValidUntil) {
      return readinessResult;
    }
    if (!readinessPromise) {
      readinessPromise = assertRuntimeTableReady({
        client,
        tableName,
        ttlAttribute,
        now: currentTime
      }).then((result) => {
        readinessResult = result;
        readinessValidUntil = Math.floor(Number(now()) || currentTime) + Math.max(0, cacheMs);
        return result;
      }).finally(() => {
        readinessPromise = null;
      });
    }
    return readinessPromise;
  };
}

export async function ensureTable({
  allowCreate = false,
  client,
  tableName,
  attributeDefinitions,
  keySchema
}) {
  try {
    await client.send(new DescribeTableCommand({ TableName: tableName }));
    return { table: tableName, created: false };
  } catch (error) {
    if (!(error instanceof ResourceNotFoundException)) throw error;
    if (!allowCreate) {
      throw dynamoStoreError('dynamodb_runtime_table_not_found');
    }
  }

  try {
    await client.send(new CreateTableCommand({
      TableName: tableName,
      AttributeDefinitions: attributeDefinitions,
      KeySchema: keySchema,
      BillingMode: 'PAY_PER_REQUEST'
    }));
    return { table: tableName, created: true };
  } catch (error) {
    if (error instanceof ResourceInUseException) return { table: tableName, created: false };
    throw error;
  }
}

export async function scanAll({ client, tableName, input = {} }) {
  const items = [];
  let ExclusiveStartKey;
  do {
    const result = await client.send(new ScanCommand({
      TableName: tableName,
      ...input,
      ...(ExclusiveStartKey ? { ExclusiveStartKey } : {})
    }));
    items.push(...(result.Items || []));
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items;
}

export async function deleteRuntimeEntityItems({ client, tableName, entityType }) {
  const items = await scanAll({
    client,
    tableName,
    input: {
      ProjectionExpression: 'pk, sk, entity_type',
      FilterExpression: 'entity_type = :entity_type',
      ExpressionAttributeValues: {
        ':entity_type': { S: entityType }
      }
    }
  });
  await batchDeleteKeys({
    client,
    tableName,
    keys: items.map(item => ({ pk: item.pk, sk: item.sk }))
  });
  return items.length;
}

export async function batchDeleteKeys({ client, tableName, keys, wait = waitForRetry }) {
  const chunks = [];
  for (let index = 0; index < keys.length; index += 25) {
    chunks.push(keys.slice(index, index + 25));
  }
  for (const chunk of chunks) {
    if (chunk.length === 0) continue;
    let pending = chunk.map(Key => ({ DeleteRequest: { Key } }));
    for (let attempt = 1; pending.length > 0 && attempt <= BATCH_DELETE_MAX_ATTEMPTS; attempt += 1) {
      const result = await client.send(new BatchWriteItemCommand({
        RequestItems: { [tableName]: pending }
      }));
      pending = result?.UnprocessedItems?.[tableName] || [];
      if (pending.length > 0 && attempt < BATCH_DELETE_MAX_ATTEMPTS) {
        await wait(Math.min(
          BATCH_DELETE_BASE_DELAY_MS * (2 ** (attempt - 1)),
          BATCH_DELETE_MAX_DELAY_MS
        ));
      }
    }
    if (pending.length > 0) throw dynamoStoreError('dynamodb_batch_delete_incomplete');
  }
}

function waitForRetry(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

export function isConditionalCheckFailed(error) {
  const name = String(error?.name || '');
  const code = String(error?.code || '');
  const message = String(error?.message || '');
  return /ConditionalCheckFailed|TransactionCanceled|condition/i.test(`${name} ${code} ${message}`);
}

export function dynamoStoreError(code, statusCode = 503) {
  const error = new Error(code);
  error.code = code;
  error.statusCode = statusCode;
  return error;
}

function isLocalDynamoEndpoint(value = '') {
  const raw = text(value);
  if (!raw) return false;
  try {
    const url = new URL(raw.includes('://') ? raw : `http://${raw}`);
    return ['http:', 'https:'].includes(url.protocol)
      && !url.username
      && !url.password
      && isLoopbackHostname(url.hostname);
  } catch {
    return false;
  }
}

function text(value) {
  return String(value || '').trim();
}
