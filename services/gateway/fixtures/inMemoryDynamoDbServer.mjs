import http from 'node:http';
import { randomUUID } from 'node:crypto';

const CONTENT_TYPE = 'application/x-amz-json-1.0';
const MAX_REQUEST_BODY_BYTES = 1_048_576;

export async function startInMemoryDynamoDbServer(options = {}) {
  const host = options.host || '127.0.0.1';
  if (host !== '127.0.0.1') {
    throw new Error('fixture_host_must_be_ipv4_loopback');
  }
  const tables = new Map();
  const requests = [];
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST') {
      return sendError(res, 404, 'ResourceNotFoundException', 'Unsupported route');
    }

    const target = String(req.headers['x-amz-target'] || '').split('.').pop();
    let input;
    try {
      input = await readJsonBody(req);
    } catch (error) {
      return sendError(
        res,
        Number(error?.statusCode || 400),
        error?.statusCode === 413 ? 'RequestEntityTooLarge' : 'ValidationException',
        error?.statusCode === 413 ? 'Request body exceeds the fixture limit' : 'Invalid request body'
      );
    }
    requests.push({ target, input: structuredClone(input) });

    try {
      const output = handleRequest({ target, input, tables });
      sendJson(res, output);
    } catch (error) {
      sendError(
        res,
        Number(error?.statusCode || 400),
        error?.name || 'InternalServerError',
        error?.message || 'In-memory DynamoDB request failed',
        error?.details
      );
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, host, resolve);
  });
  const address = server.address();

  return {
    endpoint: `http://${host}:${address.port}`,
    requests,
    snapshot() {
      return Object.fromEntries(
        [...tables.entries()].map(([name, table]) => [
          name,
          {
            item_count: table.items.size,
            key_schema: structuredClone(table.KeySchema)
          }
        ])
      );
    },
    close() {
      return new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
  };
}

function handleRequest({ target, input, tables }) {
  switch (target) {
    case 'ListTables':
      return {
        TableNames: [...tables.keys()].sort().slice(0, input.Limit || 100)
      };
    case 'CreateTable':
      return createTable({ input, tables });
    case 'DescribeTable':
      return {
        Table: publicTable(requireTable(tables, input.TableName))
      };
    case 'DescribeTimeToLive':
      requireTable(tables, input.TableName);
      return {
        TimeToLiveDescription: {
          TimeToLiveStatus: 'ENABLED',
          AttributeName: 'expires_at'
        }
      };
    case 'PutItem':
      return putItem({ input, tables });
    case 'UpdateItem':
      return updateItem({ input, tables });
    case 'GetItem':
      return getItem({ input, tables });
    case 'Query':
      return queryItems({ input, tables });
    case 'Scan':
      return scanItems({ input, tables });
    case 'TransactWriteItems':
      return transactWriteItems({ input, tables });
    case 'BatchWriteItem':
      return batchWriteItems({ input, tables });
    default:
      throw serviceError('UnknownOperationException', `Unsupported operation: ${target || 'missing'}`);
  }
}

function createTable({ input, tables }) {
  const tableName = String(input.TableName || '');
  if (!tableName) {
    throw serviceError('ValidationException', 'TableName is required');
  }
  if (tables.has(tableName)) {
    throw serviceError('ResourceInUseException', `Table already exists: ${tableName}`);
  }

  const table = {
    TableName: tableName,
    TableStatus: 'ACTIVE',
    AttributeDefinitions: structuredClone(input.AttributeDefinitions || []),
    KeySchema: structuredClone(input.KeySchema || []),
    BillingModeSummary: {
      BillingMode: input.BillingMode || 'PAY_PER_REQUEST'
    },
    items: new Map()
  };
  tables.set(tableName, table);

  return { TableDescription: publicTable(table) };
}

function putItem({ input, tables }) {
  const table = requireTable(tables, input.TableName);
  const key = itemKey(table, input.Item);
  const existing = table.items.get(key);
  if (
    (requiresAbsentItem(input.ConditionExpression) && existing)
    || (input.ConditionExpression
      && !requiresAbsentItem(input.ConditionExpression)
      && !expressionConditionMatches(existing, input))
  ) {
    throw serviceError(
      'ConditionalCheckFailedException',
      'The conditional request failed'
    );
  }
  table.items.set(key, structuredClone(input.Item || {}));
  return {};
}

function getItem({ input, tables }) {
  const table = requireTable(tables, input.TableName);
  const item = table.items.get(itemKey(table, input.Key));
  return item ? { Item: structuredClone(item) } : {};
}

function updateItem({ input, tables }) {
  const table = requireTable(tables, input.TableName);
  const key = itemKey(table, input.Key);
  const existing = table.items.get(key) || structuredClone(input.Key || {});
  if (
    input.ConditionExpression
    && /migration_complete|last_sort_key/u.test(input.ConditionExpression)
    && !expressionConditionMatches(existing, input)
  ) {
    throw serviceError(
      'ConditionalCheckFailedException',
      'The conditional request failed'
    );
  }
  const latestSortKey = input.ExpressionAttributeValues?.[':latest_sort_key'];
  const existingSortKey = existing.latest_sort_key;
  if (
    existingSortKey
    && latestSortKey
    && String(existingSortKey.S || '') >= String(latestSortKey.S || '')
  ) {
    throw serviceError(
      'ConditionalCheckFailedException',
      'The conditional request failed'
    );
  }
  for (const [, attribute, token] of String(input.UpdateExpression || '').matchAll(/([\w]+)\s*=\s*(:[\w]+)/gu)) {
    existing[attribute] = input.ExpressionAttributeValues?.[token];
  }
  table.items.set(key, existing);
  return { Attributes: structuredClone(existing) };
}

function queryItems({ input, tables }) {
  const table = requireTable(tables, input.TableName);
  const hashKey = table.KeySchema.find((entry) => entry.KeyType === 'HASH')?.AttributeName;
  const rangeKey = table.KeySchema.find((entry) => entry.KeyType === 'RANGE')?.AttributeName;
  const expectedHash = input.ExpressionAttributeValues?.[':pk'];
  const rangePrefix = input.ExpressionAttributeValues?.[':turn']
    || input.ExpressionAttributeValues?.[':prefix'];
  const beforeSortKey = input.ExpressionAttributeValues?.[':before'];
  const afterSortKey = input.ExpressionAttributeValues?.[':after'];
  const exactSortKey = input.ExpressionAttributeValues?.[':sk'];

  let items = [...table.items.values()]
    .filter((item) => !hashKey || !expectedHash || attributeEquals(item[hashKey], expectedHash))
    .filter((item) => (
      !rangePrefix
      || !rangeKey
      || attributeText(item[rangeKey]).startsWith(attributeText(rangePrefix))
    ))
    .filter((item) => (
      !beforeSortKey
      || attributeText(item[rangeKey]) < attributeText(beforeSortKey)
    ))
    .filter((item) => (
      !afterSortKey
      || attributeText(item[rangeKey]) > attributeText(afterSortKey)
    ))
    .filter((item) => (
      !exactSortKey
      || attributeEquals(item[rangeKey], exactSortKey)
    ))
    .sort((left, right) => {
      const comparison = attributeText(left[rangeKey]).localeCompare(attributeText(right[rangeKey]));
      return input.ScanIndexForward === false ? -comparison : comparison;
    });

  items = afterExclusiveStartKey(table, items, input.ExclusiveStartKey);
  const page = paginate(table, items, input.Limit);
  return {
    Count: page.items.length,
    Items: structuredClone(page.items),
    ScannedCount: page.items.length,
    ...(page.lastEvaluatedKey ? { LastEvaluatedKey: page.lastEvaluatedKey } : {})
  };
}

function scanItems({ input, tables }) {
  const table = requireTable(tables, input.TableName);
  const expectedEntityType = input.ExpressionAttributeValues?.[':entity_type'];
  let items = [...table.items.values()]
    .filter((item) => (
      !expectedEntityType
      || attributeEquals(item.entity_type, expectedEntityType)
    ));

  items = afterExclusiveStartKey(table, items, input.ExclusiveStartKey);
  const page = paginate(table, items, input.Limit);
  if (input.Select === 'COUNT') {
    return {
      Count: page.items.length,
      ScannedCount: page.items.length,
      ...(page.lastEvaluatedKey ? { LastEvaluatedKey: page.lastEvaluatedKey } : {})
    };
  }
  return {
    Count: page.items.length,
    Items: structuredClone(page.items),
    ScannedCount: page.items.length,
    ...(page.lastEvaluatedKey ? { LastEvaluatedKey: page.lastEvaluatedKey } : {})
  };
}

function transactWriteItems({ input, tables }) {
  const operations = (input.TransactItems || []).map((entry) => {
    if (entry.Put) {
      const put = entry.Put;
      const table = requireTable(tables, put.TableName);
      return {
        kind: 'put',
        put,
        table,
        key: itemKey(table, put.Item)
      };
    }
    if (entry.Update) {
      const update = entry.Update;
      const table = requireTable(tables, update.TableName);
      return {
        kind: 'update',
        update,
        table,
        key: itemKey(table, update.Key)
      };
    }
    if (entry.Delete) {
      const deletion = entry.Delete;
      const table = requireTable(tables, deletion.TableName);
      return {
        kind: 'delete',
        table,
        key: itemKey(table, deletion.Key)
      };
    }
    return { kind: 'unsupported' };
  });

  const cancellationReasons = operations.map((operation) => ({
    Code: transactionConditionMatches(operation)
      ? 'None'
      : 'ConditionalCheckFailed'
  }));
  if (cancellationReasons.some((reason) => reason.Code === 'ConditionalCheckFailed')) {
    throw serviceError(
      'TransactionCanceledException',
      'Transaction cancelled because a condition failed',
      {
        CancellationReasons: cancellationReasons
      }
    );
  }

  for (const operation of operations) {
    if (operation.kind === 'put') {
      operation.table.items.set(
        operation.key,
        structuredClone(operation.put.Item || {})
      );
    }
    if (operation.kind === 'update') {
      const current = operation.table.items.get(operation.key);
      operation.table.items.set(
        operation.key,
        applyUpdateExpression(current, operation.update)
      );
    }
    if (operation.kind === 'delete') {
      operation.table.items.delete(operation.key);
    }
  }
  return {};
}

function transactionConditionMatches(operation) {
  if (operation.kind === 'put') {
    return !(
      requiresAbsentItem(operation.put.ConditionExpression)
      && operation.table.items.has(operation.key)
    );
  }
  if (operation.kind === 'update') {
    const current = operation.table.items.get(operation.key);
    return expressionConditionMatches(current, operation.update);
  }
  return true;
}

function expressionConditionMatches(item, input = {}) {
  const expression = String(input.ConditionExpression || '').trim();
  if (!expression) return true;
  if (!item) return false;
  return expression.split(/\s+AND\s+/i).every((clause) => {
    const normalizedClause = clause.trim().replace(/^\(+|\)+$/gu, '').trim();
    const absent = normalizedClause.match(/^attribute_not_exists\(([^)]+)\)?$/iu);
    if (absent) {
      const attributeName = resolveAttributeName(absent[1], input.ExpressionAttributeNames);
      return item[attributeName] === undefined;
    }
    const match = normalizedClause.match(/^([#A-Za-z0-9_.-]+)\s*=\s*(:[A-Za-z0-9_.-]+)$/u);
    if (!match) return false;
    const attributeName = resolveAttributeName(match[1], input.ExpressionAttributeNames);
    const expected = input.ExpressionAttributeValues?.[match[2]];
    return attributeEquals(item[attributeName], expected);
  });
}

function applyUpdateExpression(item = {}, input = {}) {
  const updated = structuredClone(item || {});
  const expression = String(input.UpdateExpression || '');
  const setMatch = expression.match(/\bSET\s+([\s\S]*?)(?=\s+REMOVE\s+|$)/i);
  const removeMatch = expression.match(/\bREMOVE\s+([\s\S]*)$/i);

  for (const assignment of splitExpressionList(setMatch?.[1])) {
    const match = assignment.match(/^([#A-Za-z0-9_.-]+)\s*=\s*(:[A-Za-z0-9_.-]+)$/);
    if (!match) continue;
    const attributeName = resolveAttributeName(match[1], input.ExpressionAttributeNames);
    const value = input.ExpressionAttributeValues?.[match[2]];
    updated[attributeName] = structuredClone(value);
  }
  for (const token of splitExpressionList(removeMatch?.[1])) {
    delete updated[resolveAttributeName(token, input.ExpressionAttributeNames)];
  }
  return updated;
}

function splitExpressionList(value = '') {
  return String(value)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function resolveAttributeName(token, names = {}) {
  const value = String(token || '').trim();
  return names?.[value] || value;
}

function batchWriteItems({ input, tables }) {
  for (const [tableName, requests] of Object.entries(input.RequestItems || {})) {
    const table = requireTable(tables, tableName);
    for (const request of requests || []) {
      if (request.DeleteRequest?.Key) {
        table.items.delete(itemKey(table, request.DeleteRequest.Key));
      }
      if (request.PutRequest?.Item) {
        table.items.set(
          itemKey(table, request.PutRequest.Item),
          structuredClone(request.PutRequest.Item)
        );
      }
    }
  }
  return { UnprocessedItems: {} };
}

function requireTable(tables, tableName) {
  const table = tables.get(String(tableName || ''));
  if (!table) {
    throw serviceError(
      'ResourceNotFoundException',
      `Requested resource not found: ${tableName || 'missing'}`
    );
  }
  return table;
}

function publicTable(table) {
  return {
    TableName: table.TableName,
    TableStatus: table.TableStatus,
    AttributeDefinitions: structuredClone(table.AttributeDefinitions),
    KeySchema: structuredClone(table.KeySchema),
    BillingModeSummary: structuredClone(table.BillingModeSummary),
    ItemCount: table.items.size
  };
}

function paginate(table, items, limit) {
  const normalizedLimit = Math.max(0, Number(limit) || items.length);
  if (normalizedLimit === 0 || items.length <= normalizedLimit) {
    return { items };
  }
  const pageItems = items.slice(0, normalizedLimit);
  return {
    items: pageItems,
    lastEvaluatedKey: extractKey(table, pageItems.at(-1))
  };
}

function afterExclusiveStartKey(table, items, exclusiveStartKey) {
  if (!exclusiveStartKey) return items;
  const startKey = itemKey(table, exclusiveStartKey);
  const index = items.findIndex((item) => itemKey(table, item) === startKey);
  return index === -1 ? items : items.slice(index + 1);
}

function extractKey(table, item = {}) {
  return Object.fromEntries(
    table.KeySchema.map(({ AttributeName }) => [
      AttributeName,
      structuredClone(item[AttributeName])
    ])
  );
}

function itemKey(table, item = {}) {
  return table.KeySchema
    .map(({ AttributeName }) => (
      `${AttributeName}=${JSON.stringify(item?.[AttributeName] || null)}`
    ))
    .join('|');
}

function attributeEquals(left, right) {
  return JSON.stringify(left || null) === JSON.stringify(right || null);
}

function attributeText(value) {
  if (!value || typeof value !== 'object') return '';
  return String(value.S ?? value.N ?? value.BOOL ?? '');
}

function requiresAbsentItem(expression) {
  return /attribute_not_exists\s*\(/i.test(String(expression || ''));
}

function serviceError(name, message, details = {}) {
  const error = new Error(message);
  error.name = name;
  error.statusCode = 400;
  error.details = details;
  return error;
}

async function readJsonBody(req) {
  const chunks = [];
  let totalBytes = 0;
  let oversized = false;
  for await (const chunk of req) {
    totalBytes += chunk.byteLength;
    if (totalBytes > MAX_REQUEST_BODY_BYTES) {
      oversized = true;
      continue;
    }
    chunks.push(chunk);
  }
  if (oversized) {
    const error = new Error('fixture_request_body_too_large');
    error.statusCode = 413;
    throw error;
  }
  const body = Buffer.concat(chunks).toString('utf8');
  return body ? JSON.parse(body) : {};
}

function sendJson(res, body, statusCode = 200) {
  res.writeHead(statusCode, {
    'content-type': CONTENT_TYPE,
    'x-amzn-requestid': randomUUID()
  });
  res.end(JSON.stringify(body || {}));
}

function sendError(res, statusCode, name, message, details = {}) {
  res.writeHead(statusCode, {
    'content-type': CONTENT_TYPE,
    'x-amzn-errortype': name,
    'x-amzn-requestid': randomUUID()
  });
  res.end(JSON.stringify({
    __type: `com.amazonaws.dynamodb.v20120810#${name}`,
    message,
    ...details
  }));
}
