import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BatchWriteItemCommand,
  CreateTableCommand,
  DescribeTableCommand,
  DescribeTimeToLiveCommand,
  ResourceInUseException,
  ResourceNotFoundException,
  ScanCommand
} from '@aws-sdk/client-dynamodb';
import {
  batchDeleteKeys,
  assertRuntimeTableReady,
  createDynamoDbClient,
  deleteRuntimeEntityItems,
  dynamoStoreError,
  ensureTable,
  isConditionalCheckFailed,
  normalizeDynamoDbConfig,
  scanAll
} from '../src/runtime/dynamodbClient.mjs';

test('runtime readiness fails closed unless the configured TTL attribute is active', async () => {
  const client = {
    async send(command) {
      if (command instanceof DescribeTableCommand) {
        return {
          Table: {
            TableName: 'runtime-test',
            TableStatus: 'ACTIVE',
            AttributeDefinitions: [
              { AttributeName: 'pk', AttributeType: 'S' },
              { AttributeName: 'sk', AttributeType: 'S' }
            ],
            KeySchema: [
              { AttributeName: 'pk', KeyType: 'HASH' },
              { AttributeName: 'sk', KeyType: 'RANGE' }
            ]
          }
        };
      }
      if (command instanceof DescribeTimeToLiveCommand) {
        return { TimeToLiveDescription: { TimeToLiveStatus: 'ENABLED', AttributeName: 'other' } };
      }
      assert.fail(`unexpected command ${command.constructor.name}`);
    }
  };
  await assert.rejects(
    () => assertRuntimeTableReady({ client, tableName: 'runtime-test', ttlAttribute: 'expires_at' }),
    error => error.code === 'dynamodb_runtime_ttl_not_enabled'
  );
});

test('DynamoDB configuration recognizes loopback endpoints and explicit credential aliases', () => {
  const local = normalizeDynamoDbConfig({
    endpoint: 'localhost:8000',
    runtime_table: 'runtime-local',
    region: 'us-west-2'
  }, {});
  assert.equal(local.local, true);
  assert.equal(local.runtimeTable, 'runtime-local');
  assert.equal(local.retentionDays, null);

  const explicit = normalizeDynamoDbConfig({
    endpoint: 'https://dynamodb.example',
    tableName: 'runtime-prod',
    access_key_id: 'access',
    secret_access_key: 'secret',
    session_token: 'session'
  }, {});
  assert.equal(explicit.local, false);
  assert.equal(explicit.accessKeyId, 'access');
  assert.equal(explicit.secretAccessKey, 'secret');
  assert.equal(explicit.sessionToken, 'session');

  for (const endpoint of [
    'ftp://localhost:8000',
    'http://' + 'user:password' + '@localhost:8000',
    'https://dynamodb.example'
  ]) {
    if (endpoint.startsWith('https:')) {
      assert.equal(normalizeDynamoDbConfig({ endpoint }, {}).local, false);
    } else {
      assert.throws(
        () => normalizeDynamoDbConfig({ endpoint }, {}),
        error => error.code === 'dynamodb_endpoint_invalid'
      );
    }
  }
  assert.throws(
    () => normalizeDynamoDbConfig({ endpoint: 'http://dynamodb.example' }, {}),
    error => error.code === 'dynamodb_endpoint_invalid'
  );

  const client = createDynamoDbClient({
    endpoint: 'http://127.0.0.1:8000',
    region: 'us-west-2'
  });
  client.destroy();
});

test('ensureTable handles existing tables, races, and unexpected describe errors', async () => {
  const existing = await ensureTable({
    client: {
      async send(command) {
        assert.equal(command instanceof DescribeTableCommand, true);
        return {};
      }
    },
    tableName: 'existing',
    attributeDefinitions: [],
    keySchema: []
  });
  assert.deepEqual(existing, { table: 'existing', created: false });

  const raced = await ensureTable({
    allowCreate: true,
    client: {
      async send(command) {
      if (command instanceof DescribeTableCommand) {
          throw new ResourceNotFoundException({
            $metadata: {},
            message: 'missing'
          });
        }
        if (command instanceof CreateTableCommand) {
          throw new ResourceInUseException({
            $metadata: {},
            message: 'created concurrently'
          });
        }
        assert.fail(`unexpected command ${command.constructor.name}`);
      }
    },
    tableName: 'raced',
    attributeDefinitions: [],
    keySchema: []
  });
  assert.deepEqual(raced, { table: 'raced', created: false });

  const describeFailure = new Error('permission denied');
  await assert.rejects(
    ensureTable({
      client: {
        async send() {
          throw describeFailure;
        }
      },
      tableName: 'forbidden',
      attributeDefinitions: [],
      keySchema: []
    }),
    error => error === describeFailure
  );
});

test('DynamoDB scan and batch deletion follow pagination and 25-item limits', async () => {
  const commands = [];
  const client = {
    async send(command) {
      commands.push(command);
      if (command instanceof ScanCommand) {
        return command.input.ExclusiveStartKey
          ? {
              Items: [{ pk: { S: 'pk-2' }, sk: { S: 'sk-2' } }]
            }
          : {
              Items: [{ pk: { S: 'pk-1' }, sk: { S: 'sk-1' } }],
              LastEvaluatedKey: { pk: { S: 'next' } }
            };
      }
      if (command instanceof BatchWriteItemCommand) return {};
      assert.fail(`unexpected command ${command.constructor.name}`);
    }
  };

  const items = await scanAll({
    client,
    tableName: 'runtime',
    input: {
      FilterExpression: 'entity_type = :entity_type'
    }
  });
  assert.equal(items.length, 2);
  assert.equal(commands.filter(command => command instanceof ScanCommand).length, 2);

  await batchDeleteKeys({
    client,
    tableName: 'runtime',
    keys: Array.from({ length: 26 }, (_, index) => ({
      pk: { S: `pk-${index}` },
      sk: { S: `sk-${index}` }
    }))
  });
  assert.deepEqual(
    commands
      .filter(command => command instanceof BatchWriteItemCommand)
      .map(command => command.input.RequestItems.runtime.length),
    [25, 1]
  );

  const deleted = await deleteRuntimeEntityItems({
    client,
    tableName: 'runtime',
    entityType: 'event'
  });
  assert.equal(deleted, 2);
});

test('DynamoDB batch deletion retries only unprocessed keys and fails after bounded attempts', async () => {
  const commands = [];
  const delays = [];
  const keys = Array.from({ length: 3 }, (_, index) => ({
    pk: { S: `retry-pk-${index}` },
    sk: { S: `retry-sk-${index}` }
  }));
  const client = {
    async send(command) {
      commands.push(command);
      if (commands.length === 1) {
        return { UnprocessedItems: { runtime: [command.input.RequestItems.runtime[1]] } };
      }
      if (commands.length === 2) {
        return { UnprocessedItems: { runtime: [command.input.RequestItems.runtime[0]] } };
      }
      return {};
    }
  };

  await batchDeleteKeys({
    client,
    tableName: 'runtime',
    keys,
    wait: async milliseconds => delays.push(milliseconds)
  });

  assert.deepEqual(commands.map(command => command.input.RequestItems.runtime.length), [3, 1, 1]);
  assert.deepEqual(commands.slice(1).map(command => command.input.RequestItems.runtime[0].DeleteRequest.Key), [keys[1], keys[1]]);
  assert.deepEqual(delays, [25, 50]);

  let attempts = 0;
  await assert.rejects(
    () => batchDeleteKeys({
      client: {
        async send(command) {
          attempts += 1;
          return { UnprocessedItems: { runtime: command.input.RequestItems.runtime } };
        }
      },
      tableName: 'runtime',
      keys: [keys[0]],
      wait: async () => {}
    }),
    error => error.code === 'dynamodb_batch_delete_incomplete' && error.statusCode === 503
  );
  assert.equal(attempts, 5);
});

test('DynamoDB 127/8 loopback aliases use fixed local credentials without network access', async () => {
  const endpoint = 'http://127.0.0.2:8000';
  const normalized = normalizeDynamoDbConfig({ endpoint }, {});
  const client = createDynamoDbClient({ endpoint });

  try {
    assert.equal(normalized.local, true);
    const credentials = await client.config.credentials();
    assert.equal(credentials.accessKeyId, 'local');
    assert.equal(credentials.secretAccessKey, 'local');
  } finally {
    client.destroy();
  }
});

test('conditional and store errors expose stable local error contracts', () => {
  for (const error of [
    { name: 'ConditionalCheckFailedException' },
    { code: 'TransactionCanceledException' },
    { message: 'condition did not match' }
  ]) {
    assert.equal(isConditionalCheckFailed(error), true);
  }
  assert.equal(isConditionalCheckFailed(new Error('network failure')), false);

  const error = dynamoStoreError('dynamodb_test_error', 409);
  assert.equal(error.code, 'dynamodb_test_error');
  assert.equal(error.statusCode, 409);
});
