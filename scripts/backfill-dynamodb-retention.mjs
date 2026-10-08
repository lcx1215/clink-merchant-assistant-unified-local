import {
  ScanCommand,
  UpdateItemCommand
} from '@aws-sdk/client-dynamodb';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig } from '../services/gateway/src/config.mjs';
import { createDynamoDbClient } from '../services/gateway/src/runtime/dynamodbClient.mjs';

const DAY_SECONDS = 86_400;
const CUSTOMER_DATA_TYPES = new Set([
  'run',
  'run_idempotency',
  'assistant_interaction',
  'event',
  'event_scope_index',
  'conversation_turn',
  'conversation_turn_scope_index',
  'conversation_turn_count_marker',
  'conversation_list_marker',
  'conversation_list_index'
]);

export function backfillExpiryForItem(item, retentionDays) {
  const entityType = item?.entity_type?.S;
  if (!CUSTOMER_DATA_TYPES.has(entityType) || item.expires_at) return null;
  const timestamp = originalTimestamp(item, entityType);
  const parsedMs = Date.parse(timestamp || '');
  if (!Number.isFinite(parsedMs)) {
    const error = new Error('retention_original_timestamp_unavailable');
    error.code = 'retention_original_timestamp_unavailable';
    throw error;
  }
  const baseSeconds = Math.floor(parsedMs / 1000);
  return baseSeconds + retentionDays * DAY_SECONDS;
}

export async function backfillRetentionTable({
  client,
  tableName,
  retentionDays,
  apply = false
}) {
  const totals = {
    scanned: 0,
    eligible: 0,
    updated: 0,
    skipped: 0,
    invalid_timestamp: 0
  };
  let ExclusiveStartKey;
  do {
    const page = await client.send(new ScanCommand({
      TableName: tableName,
      ...(ExclusiveStartKey ? { ExclusiveStartKey } : {})
    }));
    for (const item of page.Items || []) {
      totals.scanned += 1;
      let expiresAt;
      try {
        expiresAt = backfillExpiryForItem(item, retentionDays);
      } catch (error) {
        if (error?.code !== 'retention_original_timestamp_unavailable') throw error;
        totals.invalid_timestamp += 1;
        continue;
      }
      if (expiresAt === null) {
        totals.skipped += 1;
        continue;
      }
      totals.eligible += 1;
      if (!apply) continue;
      try {
        await client.send(new UpdateItemCommand({
          TableName: tableName,
          Key: { pk: item.pk, sk: item.sk },
          UpdateExpression: 'SET expires_at = :expires_at',
          ConditionExpression: 'attribute_not_exists(expires_at)',
          ExpressionAttributeValues: { ':expires_at': { N: String(expiresAt) } }
        }));
        totals.updated += 1;
      } catch (error) {
        if (error?.name === 'ConditionalCheckFailedException') {
          totals.skipped += 1;
        } else {
          throw error;
        }
      }
    }
    ExclusiveStartKey = page.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return totals;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const unknownArguments = process.argv.slice(2).filter(argument => argument !== '--apply');
  if (unknownArguments.length > 0) {
    throw new Error('usage: node scripts/backfill-dynamodb-retention.mjs [--apply]');
  }

  const config = loadConfig();
  const tableName = config.dynamoDb.runtimeTable;
  const retentionDays = config.dynamoDb.retentionDays;
  if (!tableName || config.runtimeStore.provider !== 'dynamodb') {
    throw new Error('ASSISTANT_RUNTIME_STORE=dynamodb and DYNAMODB_RUNTIME_TABLE are required');
  }
  if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 36_500) {
    throw new Error('DYNAMODB_RETENTION_DAYS must be an explicit integer from 1 to 36500');
  }

  const client = createDynamoDbClient(config.dynamoDb);
  let totals;
  try {
    totals = await backfillRetentionTable({
      client,
      tableName,
      retentionDays,
      apply
    });
  } finally {
    client.destroy();
  }

  console.log(JSON.stringify({ mode: apply ? 'apply' : 'dry-run', table: tableName, retention_days: retentionDays, ...totals }));
  if (totals.invalid_timestamp > 0) {
    throw new Error(`retention_backfill_invalid_original_timestamps:${totals.invalid_timestamp}`);
  }
}

function originalTimestamp(item, entityType) {
  if (entityType === 'conversation_list_marker') {
    const latest = parseJson(item.latest_turn_json?.S);
    return firstValidTimestamp(latest?.received_at, item.updated_at?.S, item.created_at?.S);
  }
  if (entityType === 'conversation_list_index') {
    const summary = parseJson(item.summary_json?.S);
    return firstValidTimestamp(summary?.updated_at, summary?.created_at);
  }
  if (entityType === 'run') {
    const run = parseJson(item.run_json?.S);
    return firstValidTimestamp(item.created_at?.S, run?.created_at);
  }
  return firstValidTimestamp(
    item.received_at?.S,
    item.created_at?.S,
    item.reserved_at?.S,
    item.completed_at?.S,
    item.updated_at?.S
  );
}

function firstValidTimestamp(...values) {
  return values.find(value => typeof value === 'string' && Number.isFinite(Date.parse(value))) || '';
}

function parseJson(value) {
  try {
    return JSON.parse(String(value || ''));
  } catch {
    return null;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(error?.message || 'dynamodb_retention_backfill_failed');
    process.exitCode = 1;
  });
}
