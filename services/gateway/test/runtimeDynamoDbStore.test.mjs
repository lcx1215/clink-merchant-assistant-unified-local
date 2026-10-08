import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CreateTableCommand,
  DeleteItemCommand,
  DescribeTableCommand,
  DynamoDBClient,
  GetItemCommand,
  ListTablesCommand,
  PutItemCommand,
  QueryCommand,
  ResourceNotFoundException,
  ScanCommand,
  TransactWriteItemsCommand,
  UpdateItemCommand
} from '@aws-sdk/client-dynamodb';
import { createDefaultRuntime } from '../src/runtime/defaultRuntime.mjs';
import {
  createDynamoDbConversationStorePort,
  createDynamoDbEventStorePort,
  createDynamoDbInteractionStorePort,
  createDynamoDbRunStorePort
} from '../src/runtime/dynamodbRuntimeStore.mjs';
import {
  assertRuntimeTableReady,
  createDynamoDbRuntimeReadiness,
  ensureRuntimeTable
} from '../src/runtime/dynamodbClient.mjs';
import { loadConfig } from '../src/config.mjs';

const packageRoot = path.resolve(import.meta.dirname, '../../..');
const workspaceRoot = path.resolve(packageRoot, '../..');
const testDynamoDb = readTestDynamoDbSettings(process.env);
let endpoint = testDynamoDb.endpoint;
const region = testDynamoDb.region;
const localCredentials = {
  accessKeyId: 'local',
  secretAccessKey: 'local'
};
const requireLocalDynamoDb = parseBoolean(process.env.DYNAMODB_TEST_REQUIRED || process.env.CI_DYNAMODB_TEST_REQUIRED);
let inMemoryDynamoDb;

test('in-memory DynamoDB fixture binds only to loopback and bounds request bodies', async () => {
  const { startInMemoryDynamoDbServer } = await import('../fixtures/inMemoryDynamoDbServer.mjs');
  await assert.rejects(
    startInMemoryDynamoDbServer({ host: '0.0.0.0' }),
    /fixture_host_must_be_ipv4_loopback/u
  );
  const fixture = await startInMemoryDynamoDbServer();
  try {
    assert.equal(new URL(fixture.endpoint).hostname, '127.0.0.1');
    const response = await fetch(fixture.endpoint, {
      method: 'POST',
      headers: { 'x-amz-target': 'DynamoDB_20120810.ListTables' },
      body: 'x'.repeat(1_048_577)
    });
    assert.equal(response.status, 413);
  } finally {
    await fixture.close();
  }
});

before(async () => {
  if (endpoint) return;
  const { startInMemoryDynamoDbServer } = await import(
    '../fixtures/inMemoryDynamoDbServer.mjs'
  );
  inMemoryDynamoDb = await startInMemoryDynamoDbServer();
  endpoint = inMemoryDynamoDb.endpoint;
});

after(async () => {
  await inMemoryDynamoDb?.close();
});

test('lightweight upload checker rejects Git option injection and accepts commit ranges', () => {
  const checker = path.join(packageRoot, 'scripts/check-lightweight-push-candidate.mjs');
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), 'support-agent-git-range-'));
  const outputFile = path.join(temporaryDirectory, 'git-diff-output.txt');
  try {
    for (const range of [
      `--output=${outputFile}`,
      `HEAD..--output=${outputFile}`
    ]) {
      const result = spawnSync(process.execPath, [checker, '--range', range], {
        cwd: packageRoot,
        encoding: 'utf8'
      });
      assert.notEqual(result.status, 0, `unexpectedly accepted range: ${range}`);
      assert.equal(existsSync(outputFile), false);
    }

    for (const range of ['HEAD..HEAD', 'HEAD...HEAD']) {
      const valid = spawnSync(process.execPath, [checker, `--range=${range}`], {
        cwd: packageRoot,
        encoding: 'utf8'
      });
      assert.equal(valid.status, 0, valid.stderr || valid.stdout);
    }
    assert.equal(existsSync(outputFile), false);
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

test('lightweight range size checks inspect the resolved head blob, not the worktree', () => {
  const temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), 'support-agent-range-blob-'));
  const scriptsDirectory = path.join(temporaryDirectory, 'scripts');
  const candidatePath = 'services/gateway/src/oversized.mjs';
  const candidateFile = path.join(temporaryDirectory, candidatePath);
  const checker = path.join(scriptsDirectory, 'check-lightweight-push-candidate.mjs');
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd: temporaryDirectory, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return result.stdout.trim();
  };
  try {
    mkdirSync(scriptsDirectory, { recursive: true });
    mkdirSync(path.dirname(candidateFile), { recursive: true });
    copyFileSync(path.join(packageRoot, 'scripts/check-lightweight-push-candidate.mjs'), checker);
    git('init', '--quiet');
    git('config', 'user.name', 'Support Agent Test');
    git('config', 'user.email', 'support-agent-test@example.invalid');
    writeFileSync(candidateFile, 'export const size = 1;\n');
    git('add', '--', candidatePath);
    git('commit', '--quiet', '-m', 'base');
    const base = git('rev-parse', 'HEAD');
    writeFileSync(candidateFile, 'x'.repeat(750 * 1024 + 1));
    git('add', '--', candidatePath);
    git('commit', '--quiet', '-m', 'oversized candidate');
    const head = git('rev-parse', 'HEAD');

    writeFileSync(candidateFile, 'export const size = 1;\n');
    const result = spawnSync(process.execPath, [checker, '--range', `${base}..${head}`], {
      cwd: temporaryDirectory,
      encoding: 'utf8'
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /above the 768000 byte lightweight limit/u);

    git('add', '--', candidatePath);
    git('commit', '--quiet', '-m', 'small head');
    writeFileSync(candidateFile, 'x'.repeat(750 * 1024 + 1));
    git('add', '--', candidatePath);
    writeFileSync(candidateFile, 'export const size = 1;\n');
    const staged = spawnSync(process.execPath, [checker, '--staged'], {
      cwd: temporaryDirectory,
      encoding: 'utf8'
    });
    assert.notEqual(staged.status, 0);
    assert.match(staged.stderr, /above the 768000 byte lightweight limit/u);
  } finally {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  }
});

test('DynamoDB integration tests ignore runtime AWS variables and require an explicit loopback endpoint', () => {
  assert.deepEqual(readTestDynamoDbSettings({
    AWS_REGION: 'prod-region-1',
    DYNAMODB_ENDPOINT: 'https://dynamodb.prod.example',
    DYNAMODB_TEST_REGION: 'test-region-1'
  }), {
    endpoint: '',
    region: 'test-region-1'
  });
  assert.equal(
    readTestDynamoDbSettings({
      DYNAMODB_TEST_ENDPOINT: 'http://127.0.0.1:8000'
    }).endpoint,
    'http://127.0.0.1:8000'
  );
  assert.throws(
    () => readTestDynamoDbSettings({
      DYNAMODB_TEST_ENDPOINT: 'https://dynamodb.prod.example'
    }),
    /dynamodb_test_endpoint_must_be_loopback/
  );
});

test('missing non-local runtime table fails without issuing CreateTable', async () => {
  const commands = [];
  const client = {
    async send(command) {
      commands.push(command.constructor.name);
      if (command instanceof DescribeTableCommand) {
        throw new ResourceNotFoundException({
          $metadata: {},
          message: 'table does not exist'
        });
      }
      assert.fail(`unexpected DynamoDB command: ${command.constructor.name}`);
    }
  };

  await assert.rejects(
    () => ensureRuntimeTable({
      client,
      tableName: 'test_customer_support_agent_runtime'
    }),
    (error) => error?.code === 'dynamodb_runtime_table_not_found'
  );
  assert.deepEqual(commands, ['DescribeTableCommand']);
});

test('explicit local fixture mode may create a missing runtime table', async () => {
  const commands = [];
  const client = {
    async send(command) {
      commands.push(command.constructor.name);
      if (command instanceof DescribeTableCommand) {
        throw new ResourceNotFoundException({
          $metadata: {},
          message: 'table does not exist'
        });
      }
      if (command instanceof CreateTableCommand) return {};
      assert.fail(`unexpected DynamoDB command: ${command.constructor.name}`);
    }
  };

  const result = await ensureRuntimeTable({
    allowCreate: true,
    client,
    tableName: 'assistant-local-runtime'
  });

  assert.equal(result.created, true);
  assert.deepEqual(commands, ['DescribeTableCommand', 'CreateTableCommand']);
});

test('runtime readiness validates pk/sk and exercises write, transaction, read, and query permissions', async () => {
  const sent = [];
  const healthPk = { S: '__healthcheck__#runtime' };
  const putSk = { S: 'probe#put' };
  const transactionSk = { S: 'probe#transaction' };
  const updateSk = { S: 'probe#update' };
  const client = {
    async send(command) {
      sent.push(command);
      if (command instanceof DescribeTableCommand) {
        return {
          Table: {
            TableName: 'assistant-runtime-test',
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
      if (
        command instanceof PutItemCommand
        || command instanceof TransactWriteItemsCommand
        || command instanceof UpdateItemCommand
      ) {
        return {};
      }
      if (command instanceof GetItemCommand) {
        return {
          Item: {
            pk: healthPk,
            sk: putSk,
            entity_type: { S: 'runtime_healthcheck' }
          }
        };
      }
      if (command instanceof QueryCommand) {
        return {
          Items: [
            { pk: healthPk, sk: putSk, entity_type: { S: 'runtime_healthcheck' } },
            { pk: healthPk, sk: transactionSk, entity_type: { S: 'runtime_healthcheck' } },
            { pk: healthPk, sk: updateSk, entity_type: { S: 'runtime_healthcheck' } }
          ]
        };
      }
      assert.fail(`unexpected DynamoDB command: ${command.constructor.name}`);
    }
  };

  const result = await assertRuntimeTableReady({
    client,
    tableName: 'assistant-runtime-test',
    now: 1_750_000_000_000,
    probeId: 'probe-fixed'
  });

  assert.deepEqual(
    sent.map(command => command.constructor.name),
    [
      'DescribeTableCommand',
      'PutItemCommand',
      'TransactWriteItemsCommand',
      'UpdateItemCommand',
      'GetItemCommand',
      'QueryCommand'
    ]
  );
  assert.deepEqual(sent[1].input.Item, {
    pk: healthPk,
    sk: putSk,
    entity_type: { S: 'runtime_healthcheck' },
    probe_id: { S: 'probe-fixed' },
    updated_at: { N: '1750000000000' }
  });
  assert.deepEqual(sent[2].input.TransactItems, [{
    Put: {
      TableName: 'assistant-runtime-test',
      Item: {
        pk: healthPk,
        sk: transactionSk,
        entity_type: { S: 'runtime_healthcheck' },
        probe_id: { S: 'probe-fixed' },
        updated_at: { N: '1750000000000' }
      }
    }
  }]);
  assert.deepEqual(sent[3].input.Key, {
    pk: healthPk,
    sk: updateSk
  });
  assert.equal(sent[3].input.UpdateExpression.includes('latest_sort_key'), false);
  assert.deepEqual(sent[4].input, {
    TableName: 'assistant-runtime-test',
    Key: {
      pk: healthPk,
      sk: putSk
    },
    ConsistentRead: true
  });
  assert.equal(sent[5].input.ConsistentRead, true);
  assert.equal(result.table, 'assistant-runtime-test');
  assert.equal(result.status, 'ACTIVE');
  assert.equal(result.persistence_probe, 'ok');
});

test('runtime readiness fails closed when the runtime table cannot transact', async () => {
  const client = {
    async send(command) {
      if (command instanceof DescribeTableCommand) {
        return {
          Table: {
            TableName: 'assistant-runtime-test',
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
      if (command instanceof PutItemCommand) return {};
      if (command instanceof TransactWriteItemsCommand) {
        const error = new Error('not authorized to perform dynamodb:TransactWriteItems');
        error.name = 'AccessDeniedException';
        throw error;
      }
      assert.fail(`unexpected DynamoDB command: ${command.constructor.name}`);
    }
  };

  await assert.rejects(
    () => assertRuntimeTableReady({
      client,
      tableName: 'assistant-runtime-test',
      probeId: 'probe-denied'
    }),
    (error) => error?.code === 'dynamodb_runtime_table_error'
  );
});

test('runtime readiness retries transient transaction conflicts for multi-replica health checks', async () => {
  let transactionAttempts = 0;
  const delays = [];
  const healthPk = { S: '__healthcheck__#runtime' };
  const client = {
    async send(command) {
      if (command instanceof DescribeTableCommand) {
        return {
          Table: {
            TableName: 'assistant-runtime-test',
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
      if (command instanceof PutItemCommand) return {};
      if (command instanceof TransactWriteItemsCommand) {
        transactionAttempts += 1;
        if (transactionAttempts === 1) {
          const error = new Error('transaction cancelled by a concurrent health check');
          error.name = 'TransactionCanceledException';
          error.CancellationReasons = [{ Code: 'TransactionConflict' }];
          throw error;
        }
        if (transactionAttempts === 2) {
          const error = new Error('transaction conflict');
          error.name = 'TransactionConflictException';
          throw error;
        }
        return {};
      }
      if (command instanceof UpdateItemCommand) return {};
      if (command instanceof GetItemCommand) {
        return {
          Item: {
            pk: healthPk,
            sk: { S: 'probe#put' },
            entity_type: { S: 'runtime_healthcheck' }
          }
        };
      }
      if (command instanceof QueryCommand) {
        return {
          Items: [
            { pk: healthPk, sk: { S: 'probe#put' } },
            { pk: healthPk, sk: { S: 'probe#transaction' } },
            { pk: healthPk, sk: { S: 'probe#update' } }
          ]
        };
      }
      assert.fail(`unexpected DynamoDB command: ${command.constructor.name}`);
    }
  };

  const result = await assertRuntimeTableReady({
    client,
    tableName: 'assistant-runtime-test',
    probeId: 'probe-conflict',
    transactionConflictRetry: {
      maxAttempts: 3,
      baseDelayMs: 10,
      random: () => 0,
      sleep: async (delayMs) => {
        delays.push(delayMs);
      }
    }
  });

  assert.equal(result.persistence_probe, 'ok');
  assert.equal(transactionAttempts, 3);
  assert.deepEqual(delays, [10, 20]);
});

test('runtime readiness rejects inactive runtime tables', async () => {
  const client = {
    async send() {
      return {
        Table: {
          TableName: 'assistant-runtime-test',
          TableStatus: 'CREATING',
          AttributeDefinitions: [
            { AttributeName: 'pk', AttributeType: 'S' }
          ],
          KeySchema: [
            { AttributeName: 'pk', KeyType: 'HASH' }
          ]
        }
      };
    }
  };

  await assert.rejects(
    () => assertRuntimeTableReady({
      client,
      tableName: 'assistant-runtime-test'
    }),
    (error) => error?.code === 'dynamodb_runtime_table_not_ready'
  );
});

test('runtime readiness rejects runtime tables with the wrong key schema', async () => {
  const client = {
    async send() {
      return {
        Table: {
          TableName: 'assistant-runtime-test',
          TableStatus: 'ACTIVE',
          AttributeDefinitions: [
            { AttributeName: 'pk', AttributeType: 'S' }
          ],
          KeySchema: [
            { AttributeName: 'pk', KeyType: 'HASH' }
          ]
        }
      };
    }
  };

  await assert.rejects(
    () => assertRuntimeTableReady({
      client,
      tableName: 'assistant-runtime-test'
    }),
    (error) => error?.code === 'dynamodb_runtime_table_schema_invalid'
  );
});

test('runtime readiness caches success briefly and retries immediately after an expired failure', async () => {
  let now = 1_750_000_000_000;
  let denyTransaction = false;
  let commandCount = 0;
  const healthPk = { S: '__healthcheck__#runtime' };
  const client = {
    async send(command) {
      commandCount += 1;
      if (command instanceof DescribeTableCommand) {
        return {
          Table: {
            TableName: 'assistant-runtime-test',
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
      if (command instanceof PutItemCommand) return {};
      if (command instanceof TransactWriteItemsCommand) {
        if (denyTransaction) {
          const error = new Error('not authorized to perform dynamodb:TransactWriteItems');
          error.name = 'AccessDeniedException';
          throw error;
        }
        return {};
      }
      if (command instanceof UpdateItemCommand) return {};
      if (command instanceof GetItemCommand) {
        return {
          Item: {
            pk: healthPk,
            sk: { S: 'probe#put' },
            entity_type: { S: 'runtime_healthcheck' }
          }
        };
      }
      if (command instanceof QueryCommand) {
        return {
          Items: [
            { pk: healthPk, sk: { S: 'probe#put' } },
            { pk: healthPk, sk: { S: 'probe#transaction' } },
            { pk: healthPk, sk: { S: 'probe#update' } }
          ]
        };
      }
      assert.fail(`unexpected DynamoDB command: ${command.constructor.name}`);
    }
  };
  const ready = createDynamoDbRuntimeReadiness({
    client,
    tableName: 'assistant-runtime-test',
    cacheMs: 30_000,
    now: () => now
  });

  await ready();
  assert.equal(commandCount, 6);
  await ready();
  assert.equal(commandCount, 6);

  now += 30_001;
  denyTransaction = true;
  await assert.rejects(
    () => ready(),
    (error) => error?.code === 'dynamodb_runtime_table_error'
  );
  assert.equal(commandCount, 9);

  denyTransaction = false;
  await ready();
  assert.equal(commandCount, 15);
});

test('runtime store configure calls the strict readiness hook before counting runs', async () => {
  let ensureCalls = 0;
  const state = {
    config: { runtimeTable: 'assistant-runtime-test' },
    merge() {},
    getClient() {
      return {
        async send(command) {
          assert.equal(command instanceof ScanCommand, true);
          return { Count: 0 };
        }
      };
    },
    async ensure() {
      ensureCalls += 1;
    }
  };
  const runs = createDynamoDbRunStorePort(state);

  const result = await runs.configure();

  assert.equal(ensureCalls, 1);
  assert.equal(result.runs, 0);
});

test('DynamoDB event and conversation records write primary and scope index atomically', async () => {
  const sent = [];
  const fakeClient = {
    async send(command) {
      sent.push(command);
      return {};
    }
  };
  const state = {
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => fakeClient,
    ensure: async () => {}
  };
  const events = createDynamoDbEventStorePort(state);
  const conversations = createDynamoDbConversationStorePort(state);

  await events.record({
    event_type: 'assistant.answer',
    session_id: 'sess_atomic',
    auth_context: scopedIdentity(),
    page_context: {
      title: 'Contact alice.customer@example.com',
      safe_metadata: { contact_email: 'alice.customer@example.com' }
    }
  });
  await conversations.recordTurn({
    input: {
      caller: 'dashboard-customer-support-agent',
      message: '   ',
      question: 'Atomic conversation for alice.customer@example.com with card 4242 4242 4242 4242',
      quick_question: 'must not replace the first non-empty alias',
      conversation: {
        conversation_id: 'conversation_atomic',
        session_id: 'sess_atomic'
      },
      auth_context: scopedIdentity(),
      identity_scope: scopedIdentity()
    },
    answer: {
      request_id: 'req_atomic',
      reply: 'Atomic answer for alice.customer@example.com with card 4242 4242 4242 4242',
      intent: 'invoice',
      mode: 'answer',
      needs_handoff: false
    }
  });

  const transactions = sent.filter(command => command instanceof TransactWriteItemsCommand);
  assert.equal(transactions.length, 4);
  assert.equal(transactions[0].input.TransactItems.filter(item => item.Put).length, 2);
  assert.equal(transactions[1].input.TransactItems.filter(item => item.Put).length, 2);
  for (const transaction of transactions.slice(2)) {
    assert.equal(transaction.input.TransactItems.filter(item => item.Put).length, 1);
    assert.equal(transaction.input.TransactItems.filter(item => item.Update).length, 1);
  }
  assert.equal(sent.filter(command => command instanceof UpdateItemCommand).length, 4);
  assert.deepEqual(
    transactions[0].input.TransactItems.map(item => item.Put.Item.entity_type.S).sort(),
    ['event', 'event_scope_index']
  );
  assert.deepEqual(
    transactions[1].input.TransactItems.map(item => item.Put.Item.entity_type.S).sort(),
    ['conversation_turn', 'conversation_turn_scope_index']
  );
  const persistedTurns = transactions[1].input.TransactItems
    .map(item => item.Put.Item)
    .map(item => JSON.parse(item.turn_json.S));
  assert.deepEqual(
    persistedTurns.map(turn => turn.conversation_id),
    ['conversation_atomic', 'conversation_atomic']
  );
  assert.ok(persistedTurns.every(turn => turn.question.includes('Atomic conversation')));
  assert.doesNotMatch(JSON.stringify(persistedTurns), /alice\.customer@example\.com|4242 4242 4242 4242/u);
  const persistedConversationItems = transactions[1].input.TransactItems
    .map(item => item.Put.Item)
    .filter(item => item.entity_type.S === 'conversation_turn');
  assert.equal(
    persistedConversationItems[0].pk.S,
    'CONV#conversation_atomic#t=tenant_example#a=acct_demo#u=user_ops'
  );
  assert.equal(persistedConversationItems.length, 1);
  const persistedEventValues = transactions[0].input.TransactItems
    .map(item => item.Put.Item.event_json.S)
    .join(' ');
  assert.doesNotMatch(persistedEventValues, /alice\.customer@example\.com/u);
});

test('DynamoDB interaction writes conversation, event, indexes, and idempotency receipt in one transaction', async () => {
  const sent = [];
  const fakeClient = {
    async send(command) {
      sent.push(command);
      return {};
    }
  };
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test', retentionDays: 7 },
    getClient: () => fakeClient,
    ensure: async () => {}
  });

  const fixture = interactionFixture();
  const reservation = await interactions.reserve({
    endpoint: fixture.conversation.endpoint,
    input: fixture.conversation.input
  });
  const result = await interactions.record({
    ...fixture,
    reservation
  });

  assert.equal(result.ok, true);
  assert.equal(result.reused, false);
  assert.equal(sent.filter(command => command instanceof TransactWriteItemsCommand).length, 3);
  assert.equal(sent[0] instanceof PutItemCommand, true);
  assert.equal(sent[0].input.Item.status.S, 'processing');
  assert.equal(
    Number(sent[0].input.Item.expires_at.N),
    Math.floor(Date.parse(sent[0].input.Item.reserved_at.S) / 1000) + 7 * 86_400
  );
  assert.equal(sent[0].input.ConditionExpression.includes('attribute_not_exists(pk)'), true);
  assert.equal(sent.filter(command => command instanceof TransactWriteItemsCommand).length, 3);
  assert.ok(sent.filter(command => command instanceof UpdateItemCommand).length >= 4);
  assert.deepEqual(
    sent[1].input.TransactItems
      .filter(item => item.Put)
      .map(item => item.Put.Item.entity_type.S)
      .sort(),
    [
      'conversation_turn',
      'conversation_turn_scope_index',
      'event',
      'event_scope_index'
    ]
  );
  const persistedItems = sent[1].input.TransactItems.filter(item => item.Put).map(item => item.Put.Item);
  assert.equal(persistedItems.every(item => Number(item.expires_at?.N) > 0), true);
  for (const item of persistedItems) {
    const timestamp = item.received_at?.S;
    if (timestamp) {
      assert.equal(
        Number(item.expires_at.N),
        Math.floor(Date.parse(timestamp) / 1000) + 7 * 86_400
      );
    }
  }
  const receiptUpdate = sent[1].input.TransactItems.find(item => item.Update).Update;
  assert.match(receiptUpdate.ConditionExpression, /reservation_token/);
  assert.equal(
    receiptUpdate.ExpressionAttributeValues[':reservation_token'].S,
    reservation.token
  );
  assert.equal(Number(receiptUpdate.ExpressionAttributeValues[':expires_at'].N) > 0, true);
});

test('DynamoDB interaction persists compact internal I/O summary without exposing it publicly', async () => {
  const sent = [];
  const fakeClient = {
    async send(command) {
      sent.push(command);
      return {};
    }
  };
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => fakeClient,
    ensure: async () => {}
  });
  const fixture = interactionFixture();
  fixture.conversation.answer.run_context = {
    schema_version: 'assistant.run_context.v1',
    io_detail: {
      schema_version: 'assistant.run_io_detail.v1',
      operations: {
        gateway_auth: {
          status: 'ok',
          attempts: 1,
          latency_ms: 11
        },
        model_generate: {
          status: 'error',
          attempts: 1,
          latency_ms: 900,
          queue_ms: 20,
          reason: 'provider_error'
        },
        hidden_operation: {
          status: 'ok',
          attempts: 99,
          latency_ms: 99
        }
      }
    }
  };

  const reservation = await interactions.reserve({
    endpoint: fixture.conversation.endpoint,
    input: fixture.conversation.input
  });
  await interactions.record({
    ...fixture,
    reservation
  });

  const transaction = sent.find(command => command instanceof TransactWriteItemsCommand);
  const conversationPut = transaction.input.TransactItems
    .find(item => item.Put?.Item?.entity_type?.S === 'conversation_turn');
  const storedTurn = JSON.parse(conversationPut.Put.Item.turn_json.S);

  assert.deepEqual(storedTurn.io_summary, {
    schema_version: 'assistant.run_io_summary.v1',
    operations: {
      gateway_auth: {
        status: 'ok',
        attempts: 1,
        latency_ms: 11
      },
      model_generate: {
        status: 'error',
        attempts: 1,
        latency_ms: 900,
        queue_ms: 20,
        reason: 'provider_error'
      }
    }
  });
  assert.equal('run_context' in storedTurn, false);
});

test('DynamoDB interaction preserves reusable knowledge references for later turns', async () => {
  const sent = [];
  const fakeClient = {
    async send(command) {
      sent.push(command);
      return {};
    }
  };
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => fakeClient,
    ensure: async () => {}
  });
  const fixture = interactionFixture();
  fixture.conversation.input.message = 'Copied Cookie: session=history_cookie_secret_987654; auth=second_cookie_secret_987654';
  fixture.conversation.input.page_context = {
    title: 'Cookie: session=local_page_secret_12345',
    entity_id: 'cus_live_89421',
    visible_text: 'This content must not persist.',
    safe_metadata: {
      privateKey: 'metadata_private_key_value_987654',
      environment: 'production'
    }
  };
  fixture.conversation.answer.evidence = [{
    id: 'subscription-status',
    document_id: 'subscription-status',
    mount_id: 'product-documentation',
    canonical_id: 'subscription-status',
    source: 'product_documentation',
    title: 'Subscription status',
    url: 'https://docs.example.com/subscriptions/status',
    citation_allowed: true
  }];

  const reservation = await interactions.reserve({
    endpoint: fixture.conversation.endpoint,
    input: fixture.conversation.input
  });
  await interactions.record({
    ...fixture,
    reservation
  });

  const transaction = sent.find(command => command instanceof TransactWriteItemsCommand);
  const conversationPut = transaction.input.TransactItems
    .find(item => item.Put?.Item?.entity_type?.S === 'conversation_turn');
  const storedTurn = JSON.parse(conversationPut.Put.Item.turn_json.S);

  assert.deepEqual(storedTurn.knowledge, [{
    id: 'subscription-status',
    document_id: 'subscription-status',
    mount_id: 'product-documentation',
    canonical_id: 'subscription-status',
    source: 'product_documentation',
    title: 'Subscription status',
    url: 'https://docs.example.com/subscriptions/status',
    visibility: 'customer'
  }]);
  assert.doesNotMatch(
    JSON.stringify(storedTurn),
    /history_cookie_secret_987654|second_cookie_secret_987654|metadata_private_key_value_987654|local_page_secret_12345|89421|This content must not persist/
  );
  assert.equal(storedTurn.page_context.title, 'Cookie: [redacted]');
  assert.equal(storedTurn.page_context.entity_id, '[redacted identifier]');
  assert.equal('visible_text' in storedTurn.page_context, false);
  assert.equal(storedTurn.page_context.safe_metadata.privateKey, '[redacted]');
});

test('DynamoDB interaction rejects a legacy receipt without a request hash', async () => {
  let attempts = 0;
  let reservationItem = null;
  const fakeClient = {
    async send(command) {
      if (command instanceof PutItemCommand) {
        attempts += 1;
        if (attempts === 2) {
          const error = new Error('interaction receipt already reserved');
          error.name = 'ConditionalCheckFailedException';
          throw error;
        }
        reservationItem = command.input.Item;
        return {};
      }
      if (command instanceof GetItemCommand) {
        const {
          request_hash: _requestHash,
          ...legacyItem
        } = reservationItem;
        return { Item: legacyItem };
      }
      assert.fail(`unexpected command: ${command.constructor.name}`);
    }
  };
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => fakeClient,
    ensure: async () => {}
  });

  const request = interactionReservationRequest();
  await interactions.reserve(request);
  await assert.rejects(
    () => interactions.reserve(request),
    (error) => (
      error?.code === 'dynamodb_interaction_duplicate'
      && error?.statusCode === 409
    )
  );
  assert.equal(attempts, 2);
});

test('DynamoDB interaction replays a completed receipt with the same payload', async () => {
  let reservationItem = null;
  const publicResponse = {
    schema_version: 'assistant.response.v1',
    request_id: 'req_atomic',
    mode: 'answer',
    product: 'Customer Support',
    reply: 'Stored answer',
    intent: 'general_support',
    model_status: { degraded: false },
    sources: []
  };
  const fakeClient = {
    async send(command) {
      if (command instanceof PutItemCommand) {
        if (!reservationItem) {
          reservationItem = command.input.Item;
          return {};
        }
        const error = new Error('interaction receipt already exists');
        error.name = 'ConditionalCheckFailedException';
        throw error;
      }
      if (command instanceof TransactWriteItemsCommand) {
        if (command.input.TransactItems.some(item => item.Update?.UpdateExpression.includes('ADD turn_count :one'))) {
          return {};
        }
        const update = command.input.TransactItems.find(item => item.Update).Update;
        reservationItem = {
          ...reservationItem,
          status: update.ExpressionAttributeValues[':completed'],
          turn_id: update.ExpressionAttributeValues[':turn_id'],
          received_at: update.ExpressionAttributeValues[':received_at'],
          request_id: update.ExpressionAttributeValues[':request_id'],
          public_response_json: update.ExpressionAttributeValues[':public_response_json']
        };
        return {};
      }
      if (command instanceof UpdateItemCommand) return {};
      if (command instanceof GetItemCommand) {
        return { Item: reservationItem };
      }
      assert.fail(`unexpected command: ${command.constructor.name}`);
    }
  };
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => fakeClient,
    ensure: async () => {}
  });
  const fixture = interactionFixture();
  fixture.conversation.public_response = publicResponse;
  const request = {
    endpoint: fixture.conversation.endpoint,
    input: fixture.conversation.input
  };

  const reservation = await interactions.reserve(request);
  await interactions.record({
    ...fixture,
    reservation
  });
  const replay = await interactions.reserve(request);

  assert.equal(replay.replay, true);
  assert.equal(replay.status, 'completed');
  assert.deepEqual(replay.response, publicResponse);
});

test('a committed interaction survives list-marker failure and replay repairs the index', async () => {
  let receipt = null;
  let indexedTurn = null;
  let failedMarkerWrites = 0;
  let markerWriteAttempts = 0;
  let legacyTurnLookups = 0;
  const fakeClient = {
    async send(command) {
      if (command instanceof PutItemCommand) {
        if (!receipt) {
          receipt = command.input.Item;
          return {};
        }
        const error = new Error('interaction receipt already exists');
        error.name = 'ConditionalCheckFailedException';
        throw error;
      }
      if (command instanceof TransactWriteItemsCommand) {
        const finalization = command.input.TransactItems
          .find(item => item.Update?.UpdateExpression.includes('public_response_json'))?.Update;
        if (finalization) {
          const scopeIndex = command.input.TransactItems
            .find(item => item.Put?.Item.entity_type?.S === 'conversation_turn_scope_index')?.Put?.Item;
          indexedTurn = scopeIndex?.turn_json;
          receipt = {
            ...receipt,
            status: finalization.ExpressionAttributeValues[':completed'],
            turn_id: finalization.ExpressionAttributeValues[':turn_id'],
            received_at: finalization.ExpressionAttributeValues[':received_at'],
            request_id: finalization.ExpressionAttributeValues[':request_id'],
            public_response_json: finalization.ExpressionAttributeValues[':public_response_json'],
            http_status: finalization.ExpressionAttributeValues[':http_status']
          };
          return {};
        }
        if (command.input.TransactItems.some(item => item.Update?.UpdateExpression.includes('ADD turn_count :one'))) {
          markerWriteAttempts += 1;
          if (failedMarkerWrites === 0) {
            failedMarkerWrites += 1;
            throw new Error('temporary list-index outage');
          }
          return {};
        }
        return {};
      }
      if (command instanceof GetItemCommand) return { Item: receipt };
      if (command instanceof QueryCommand) {
        if (command.input.KeyConditionExpression.includes('begins_with(sk, :sort_prefix)')) {
          legacyTurnLookups += 1;
          return { Items: indexedTurn ? [{ turn_json: indexedTurn }] : [] };
        }
        return { Items: [] };
      }
      if (command instanceof UpdateItemCommand) return {};
      assert.fail(`unexpected command: ${command.constructor.name}`);
    }
  };
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test', retentionDays: 30 },
    getClient: () => fakeClient,
    ensure: async () => {}
  });
  const fixture = interactionFixture();
  const request = {
    endpoint: fixture.conversation.endpoint,
    input: fixture.conversation.input
  };
  const reservation = await interactions.reserve(request);

  const recorded = await interactions.record({ ...fixture, reservation });
  assert.equal(recorded.ok, true);
  assert.equal(recorded.list_index_repair_pending, true);
  assert.equal(markerWriteAttempts, 1);
  delete receipt.turn_id;
  const replay = await interactions.reserve(request);

  assert.equal(replay.replay, true);
  assert.equal(markerWriteAttempts, 3);
  assert.equal(legacyTurnLookups, 1);
});

test('DynamoDB interaction reports an active same-payload reservation as in progress', async () => {
  let reservationItem = null;
  const fakeClient = {
    async send(command) {
      if (command instanceof PutItemCommand) {
        if (!reservationItem) {
          reservationItem = command.input.Item;
          return {};
        }
        const error = new Error('interaction receipt already exists');
        error.name = 'ConditionalCheckFailedException';
        throw error;
      }
      if (command instanceof GetItemCommand) {
        return { Item: reservationItem };
      }
      assert.fail(`unexpected command: ${command.constructor.name}`);
    }
  };
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => fakeClient,
    ensure: async () => {}
  });
  const request = interactionReservationRequest();

  await interactions.reserve(request);
  const duplicate = await interactions.reserve(request);

  assert.equal(duplicate.in_progress, true);
  assert.equal(duplicate.status, 'processing');
});

test('DynamoDB interaction rejects an existing receipt with a different payload', async () => {
  let attempts = 0;
  let reservationItem = null;
  const fakeClient = {
    async send(command) {
      if (command instanceof PutItemCommand) {
        attempts += 1;
        if (attempts === 1) {
          reservationItem = command.input.Item;
          return {};
        }
        const error = new Error('interaction receipt already reserved');
        error.name = 'ConditionalCheckFailedException';
        throw error;
      }
      if (command instanceof GetItemCommand) {
        return { Item: reservationItem };
      }
      assert.fail(`unexpected command: ${command.constructor.name}`);
    }
  };
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => fakeClient,
    ensure: async () => {}
  });

  const first = interactionFixture();
  const changed = interactionFixture();
  changed.conversation.input.message = 'Different interaction payload';
  changed.conversation.answer.reply = 'Different interaction answer';

  await interactions.reserve({
    endpoint: first.conversation.endpoint,
    input: first.conversation.input
  });
  await assert.rejects(
    () => interactions.reserve({
      endpoint: changed.conversation.endpoint,
      input: changed.conversation.input
    }),
    (error) => (
      error?.code === 'dynamodb_interaction_duplicate'
      && error?.statusCode === 409
    )
  );
  assert.equal(attempts, 2);
});

test('DynamoDB interaction reserves before model execution with a conditional write', async () => {
  let captured = null;
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        assert.equal(command instanceof PutItemCommand, true);
        captured = command.input;
        return {};
      }
    }),
    ensure: async () => {}
  });
  const reservation = await interactions.reserve(interactionReservationRequest());

  assert.equal(reservation.reserved, true);
  assert.equal(typeof reservation.token, 'string');
  assert.equal(captured.Item.reservation_token.S, reservation.token);
  assert.equal(captured.Item.status.S, 'processing');
  assert.match(captured.ConditionExpression, /attribute_not_exists\(pk\)/);
});

test('DynamoDB interaction releases only the owned processing reservation', async () => {
  let captured = null;
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        assert.equal(command instanceof DeleteItemCommand, true);
        captured = command.input;
        return {};
      }
    }),
    ensure: async () => {}
  });
  const result = await interactions.release({
    reserved: true,
    interactionKey: 'interaction-key',
    token: 'reservation-token'
  });

  assert.equal(result.released, true);
  assert.equal(captured.ExpressionAttributeValues[':reservation_token'].S, 'reservation-token');
  assert.match(captured.ConditionExpression, /#status = :processing/);
});

test('DynamoDB interaction skips missing keys and rejects mismatched reservations', async () => {
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send() {
        assert.fail('skipped or rejected interaction reached DynamoDB');
      }
    }),
    ensure: async () => {}
  });

  assert.deepEqual(await interactions.reserve({}), {
    ok: true,
    skipped: true,
    reason: 'request_key_missing'
  });
  assert.deepEqual(await interactions.release({}), {
    ok: true,
    skipped: true,
    reason: 'reservation_missing'
  });

  const fixture = interactionFixture();
  await assert.rejects(
    () => interactions.record({
      ...fixture,
      reservation: {
        reserved: true,
        interactionKey: 'wrong-interaction-key',
        token: 'reservation-token'
      }
    }),
    error => error?.code === 'dynamodb_interaction_reservation_required'
  );
});

test('DynamoDB interaction treats a failed conditional release as not owned', async () => {
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        assert.equal(command instanceof DeleteItemCommand, true);
        const error = new Error('reservation condition failed');
        error.name = 'ConditionalCheckFailedException';
        throw error;
      }
    }),
    ensure: async () => {}
  });

  assert.deepEqual(await interactions.release({
    reserved: true,
    interactionKey: 'interaction-key',
    token: 'wrong-token'
  }), {
    ok: true,
    skipped: true,
    reason: 'reservation_not_owned'
  });
});

test('DynamoDB conversation detail returns an empty envelope without querying for a missing id', async () => {
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send() {
        assert.fail('missing conversation id reached DynamoDB');
      }
    }),
    ensure: async () => {}
  });

  const result = await conversations.get({
    request_id: 'req-empty-conversation'
  });
  assert.deepEqual(result, {
    schema_version: 'assistant.conversation.detail.v1',
    request_id: 'req-empty-conversation',
    conversation_id: '',
    turns: [],
    source: 'dynamodb-conversation-store'
  });
});

test('conversation history groups persisted turns before pagination and exposes memory metadata', async () => {
  const turns = [
    conversationTurn({
      answer: 'Start with the checkout guide.',
      conversation_id: 'conversation_checkout',
      id: 'turn_checkout_first',
      question: 'How do I integrate checkout?',
      received_at: '2026-08-03T10:00:00.000Z'
    }),
    conversationTurn({
      answer: 'Verify the webhook signature before processing.',
      conversation_id: 'conversation_checkout',
      id: 'turn_checkout_latest',
      question: 'What about webhooks?',
      received_at: '2026-08-03T10:05:00.000Z'
    }),
    conversationTurn({
      answer: 'Open the balance overview.',
      conversation_id: 'conversation_balance',
      id: 'turn_balance',
      question: 'Where is my balance?',
      received_at: '2026-08-03T09:00:00.000Z'
    })
  ];
  const client = createConversationListFakeClient(turns);
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => client,
    ensure: async () => {}
  });

  const result = await conversations.list({
    auth_context: scopedIdentity(),
    exact_identity_scope: true,
    limit: 1
  });

  assert.equal(result.conversations.length, 1);
  assert.equal(result.pagination.returned, 1);
  assert.equal(result.pagination.total_available, null);
  assert.equal(result.pagination.has_more, true);
  assert.equal(typeof result.pagination.next_cursor, 'string');
  assert.equal(
    result.conversations[0].answer_preview,
    'Verify the webhook signature before processing.'
  );
  assert.equal(
    result.conversations[0].conversation_id,
    'conversation_checkout'
  );
  assert.equal(
    result.conversations[0].created_at,
    '2026-08-03T10:00:00.000Z'
  );
  assert.equal(
    result.conversations[0].question,
    'What about webhooks?'
  );
  assert.equal(
    result.conversations[0].received_at,
    '2026-08-03T10:05:00.000Z'
  );
  assert.equal(
    result.conversations[0].summary,
    'Verify the webhook signature before processing.'
  );
  assert.equal(
    result.conversations[0].title,
    'What about webhooks?'
  );
  assert.equal(result.conversations[0].turn_count, 2);
  assert.equal(
    result.conversations[0].updated_at,
    '2026-08-03T10:05:00.000Z'
  );

  const filteredResult = await conversations.list({
    auth_context: scopedIdentity(),
    exact_identity_scope: true,
    limit: 1,
    q: 'webhooks'
  });
  assert.equal(filteredResult.conversations[0].title, 'What about webhooks?');
  assert.equal(filteredResult.conversations[0].question, 'What about webhooks?');

  const secondPage = await conversations.list({
    auth_context: scopedIdentity(),
    cursor: result.pagination.next_cursor,
    exact_identity_scope: true,
    limit: 1
  });

  assert.deepEqual(
    secondPage.conversations.map(conversation => conversation.conversation_id),
    ['conversation_balance']
  );
  assert.deepEqual(secondPage.pagination, {
    limit: 1,
    returned: 1,
    total_available: null,
    has_more: false,
    next_cursor: null
  });
});

test('conversation history rejects malformed pagination cursors', async () => {
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send() {
        assert.fail('invalid cursor reached DynamoDB');
      }
    }),
    ensure: async () => {}
  });

  await assert.rejects(
    conversations.list({
      auth_context: scopedIdentity(),
      cursor: 'not-a-valid-cursor'
    }),
    error => error?.code === 'invalid_conversation_cursor'
      && error?.statusCode === 400
  );
});

test('exact conversation history reads exclude legacy partial identity scopes', async () => {
  const conversationId = 'sess_exact_scope';
  const exactTurn = conversationTurn({
    conversation_id: conversationId,
    id: 'turn_exact',
    question: 'Exact user question'
  });
  const legacyTenantTurn = conversationTurn({
    conversation_id: conversationId,
    id: 'turn_legacy_tenant',
    identity_scope: {
      tenant_id: 'tenant_example',
      scoped: true
    },
    question: 'Legacy tenant question'
  });
  const legacyAccountTurn = conversationTurn({
    conversation_id: conversationId,
    id: 'turn_legacy_merchant',
    identity_scope: {
      tenant_id: 'tenant_example',
      account_id: 'acct_demo',
      scoped: true
    },
    question: 'Legacy account question'
  });
  const queriedPartitions = [];
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        if (command instanceof GetItemCommand) return {};
        if (command instanceof UpdateItemCommand) return {};
        const pk = command.input.ExpressionAttributeValues[':pk'].S;
        queriedPartitions.push(pk);
        return {
          Items: [exactTurn, legacyTenantTurn, legacyAccountTurn]
            .map(dynamoConversationTurnItem)
        };
      }
    }),
    ensure: async () => {}
  });
  const authContext = scopedIdentity();

  const listed = await conversations.list({
    auth_context: authContext,
    exact_identity_scope: true,
    q: 'Exact user question'
  });
  const detail = await conversations.get({
    auth_context: authContext,
    conversation_id: conversationId,
    exact_identity_scope: true
  });

  assert.deepEqual(queriedPartitions, [
    'CONVS#t=tenant_example#a=acct_demo#u=user_ops',
    `CONV#${conversationId}#t=tenant_example#a=acct_demo#u=user_ops`,
    `CONV#${conversationId}`,
    `CONV#${conversationId}#t=tenant_example#a=acct_demo#u=user_ops`,
    `CONV#${conversationId}`
  ]);
  assert.deepEqual(
    listed.conversations.map(turn => turn.question),
    ['Exact user question']
  );
  assert.deepEqual(
    detail.turns.map(turn => turn.question),
    ['Exact user question']
  );
});

test('DynamoDB interaction does not hide transaction conflicts as duplicate requests', async () => {
  let reservation = null;
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        if (command instanceof PutItemCommand) return {};
        const error = new Error('transaction conflict');
        error.name = 'TransactionCanceledException';
        error.CancellationReasons = [{ Code: 'TransactionConflict' }];
        throw error;
      }
    }),
    ensure: async () => {}
  });
  const fixture = interactionFixture();
  reservation = await interactions.reserve({
    endpoint: fixture.conversation.endpoint,
    input: fixture.conversation.input
  });

  await assert.rejects(
    () => interactions.record({
      ...fixture,
      reservation
    }),
    (error) => error?.name === 'TransactionCanceledException'
  );
});

test('DynamoDB interaction receipt keys distinguish delimiter-colliding identities', async () => {
  const receipts = new Map();
  const sentKeys = [];
  const interactions = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        if (command instanceof PutItemCommand) {
          const item = command.input.Item;
          sentKeys.push(item.pk.S);
          if (receipts.has(item.pk.S)) {
            const error = new Error('receipt already exists');
            error.name = 'ConditionalCheckFailedException';
            throw error;
          }
          receipts.set(item.pk.S, item);
          return {};
        }
        if (command instanceof GetItemCommand) return { Item: receipts.get(command.input.Key.pk.S) };
        assert.fail(`unexpected command: ${command.constructor.name}`);
      }
    }),
    ensure: async () => {}
  });
  const shared = interactionFixture();
  const identityA = {
    tenant_id: 'a|b', account_id: 'c', user_id: 'd', scoped: true
  };
  const identityB = {
    tenant_id: 'a', account_id: 'b|c', user_id: 'd', scoped: true
  };
  const requestFor = identity => ({
    endpoint: shared.conversation.endpoint,
    input: {
      ...shared.conversation.input,
      auth_context: identity,
      identity_scope: identity
    }
  });

  const first = await interactions.reserve(requestFor(identityA));
  const second = await interactions.reserve(requestFor(identityB));

  assert.equal(first.reserved, true);
  assert.equal(second.reserved, true);
  assert.notEqual(sentKeys[0], sentKeys[1]);
});

test('DynamoDB interaction safely replays matching legacy receipts for delimiter identities', async () => {
  const fixture = interactionFixture();
  fixture.conversation.input.identity_scope.tenant_id = 'tenant|legacy';
  fixture.conversation.input.auth_context.tenant_id = 'tenant|legacy';
  let captured;
  const source = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        if (command instanceof PutItemCommand) {
          captured = command.input.Item;
          return {};
        }
        if (command instanceof GetItemCommand) return {};
        assert.fail(`unexpected command: ${command.constructor.name}`);
      }
    }),
    ensure: async () => {}
  });
  const original = await source.reserve({
    endpoint: fixture.conversation.endpoint,
    input: fixture.conversation.input
  });
  const components = [
    fixture.conversation.input.idempotency_key,
    fixture.conversation.endpoint,
    'scoped',
    'tenant|legacy',
    fixture.conversation.input.identity_scope.account_id,
    fixture.conversation.input.identity_scope.user_id
  ];
  const legacyKey = createHash('sha256').update(components.join('|')).digest('hex');
  const legacyReceipt = {
    ...captured,
    pk: { S: `INTERACTION#${legacyKey}` }
  };
  let writes = 0;
  const migrated = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        if (command instanceof GetItemCommand) return { Item: legacyReceipt };
        if (command instanceof PutItemCommand) {
          writes += 1;
          return {};
        }
        assert.fail(`unexpected command: ${command.constructor.name}`);
      }
    }),
    ensure: async () => {}
  });

  const replay = await migrated.reserve({
    endpoint: fixture.conversation.endpoint,
    input: fixture.conversation.input
  });

  assert.equal(original.reserved, true);
  assert.equal(replay.in_progress, true);
  assert.equal(writes, 0);

  const expiredLegacy = {
    ...legacyReceipt,
    lease_expires_at: { N: String(Math.floor(Date.now() / 1000) - 1) }
  };
  const retryPort = createDynamoDbInteractionStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        if (command instanceof GetItemCommand) return { Item: expiredLegacy };
        if (command instanceof PutItemCommand) {
          writes += 1;
          return {};
        }
        assert.fail(`unexpected command: ${command.constructor.name}`);
      }
    }),
    ensure: async () => {}
  });
  const retried = await retryPort.reserve({
    endpoint: fixture.conversation.endpoint,
    input: fixture.conversation.input
  });
  assert.equal(retried.reserved, true);
  assert.equal(writes, 1);
});

test('DynamoDB conversation detail follows paginated Query results', async () => {
  const conversationId = 'sess_paginated_runtime';
  const allTurns = Array.from({ length: 250 }, (_, index) => conversationTurn({
    conversation_id: conversationId,
    id: `turn_${String(index).padStart(3, '0')}`,
    received_at: `2026-07-09T12:${String(Math.floor(index / 60)).padStart(2, '0')}:${String(index % 60).padStart(2, '0')}.000Z`,
    question: `Question ${String(index).padStart(3, '0')}`
  }));
  const scopedPartition = `CONV#${conversationId}#t=tenant_example#a=acct_demo#u=user_ops`;
  const firstPageKey = {
    pk: { S: scopedPartition },
    sk: { S: 'TURN#page-2' }
  };
  const queryInputs = [];
  const fakeClient = {
    async send(command) {
      queryInputs.push(command.input);
      assert.equal(command.input.TableName, 'assistant-runtime-test');
      assert.equal(command.input.Limit, 200);
      const pk = command.input.ExpressionAttributeValues[':pk'].S;
      if (pk === scopedPartition && !command.input.ExclusiveStartKey) {
        assert.equal(command.input.ExclusiveStartKey, undefined);
        return {
          Items: allTurns.slice(0, 200).map(dynamoConversationTurnItem),
          LastEvaluatedKey: firstPageKey
        };
      }
      if (pk === scopedPartition && command.input.ExclusiveStartKey) {
        assert.deepEqual(command.input.ExclusiveStartKey, firstPageKey);
        return {
          Items: allTurns.slice(200).map(dynamoConversationTurnItem)
        };
      }
      if (pk === `CONV#${conversationId}`) return { Items: [] };
      assert.fail('conversation detail queried an unexpected partition');
    }
  };
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => fakeClient,
    ensure: async () => {}
  });

  const detail = await conversations.get({
    conversation_id: conversationId,
    auth_context: scopedIdentity(),
    exact_identity_scope: true
  });

  assert.equal(queryInputs.length, 3);
  assert.equal(detail.turns.length, 250);
  assert.equal(detail.turns[0].question, 'Question 000');
  assert.equal(detail.turns.at(-1).question, 'Question 249');
});

test('DynamoDB public conversation detail pages bound reads across scoped and legacy copies', async () => {
  const conversationId = 'conversation_detail_pages';
  const scopeKey = 't=tenant_example#a=acct_demo#u=user_ops';
  const turns = Array.from({ length: 3 }, (_, index) => conversationTurn({
    conversation_id: conversationId,
    id: `turn_${index}`,
    received_at: `2026-07-10T12:00:0${index}.000Z`,
    question: `Question ${index}`
  }));
  const queries = [];
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        queries.push(command.input);
        const pk = command.input.ExpressionAttributeValues[':pk'].S;
        assert.ok(command.input.Limit <= 3);
        assert.ok(pk === `CONV#${conversationId}#${scopeKey}` || pk === `CONV#${conversationId}`);
        if (command.input.ExpressionAttributeValues[':after']) {
          assert.equal(command.input.KeyConditionExpression, 'pk = :pk AND sk > :after');
        }
        const after = command.input.ExpressionAttributeValues[':after']?.S;
        const matching = turns
          .map((turn, index) => ({ turn, sortKey: `TURN#${turn.received_at}#turn_${index}` }))
          .filter(item => !after || item.sortKey > after)
          .slice(0, command.input.Limit);
        return {
          Items: matching.map(({ turn }) => dynamoConversationTurnItem(turn)),
          ...(turns.some(turn => `TURN#${turn.received_at}#${turn.id}` > matching.at(-1)?.sortKey)
            ? { LastEvaluatedKey: { pk: command.input.ExpressionAttributeValues[':pk'], sk: { S: matching.at(-1).sortKey } } }
            : {})
        };
      }
    }),
    ensure: async () => {}
  });

  const first = await conversations.get({
    conversation_id: conversationId,
    auth_context: scopedIdentity(),
    exact_identity_scope: true,
    page_direction: 'forward',
    limit: 2
  });
  const second = await conversations.get({
    conversation_id: conversationId,
    auth_context: scopedIdentity(),
    exact_identity_scope: true,
    page_direction: 'forward',
    cursor: first.pagination.next_cursor,
    limit: 2
  });

  assert.deepEqual(first.turns.map(turn => turn.question), ['Question 0', 'Question 1']);
  assert.equal(first.pagination.has_more, true);
  assert.deepEqual(second.turns.map(turn => turn.question), ['Question 2']);
  assert.equal(second.pagination.has_more, false);
  assert.equal(queries.length, 4);
});

test('DynamoDB conversation detail merges legacy history with newly scoped turns', async () => {
  const conversationId = 'conversation_upgrade_history';
  const scopeKey = 't=tenant_example#a=acct_demo#u=user_ops';
  const oldFirst = conversationTurn({
    conversation_id: conversationId,
    id: 'old-first',
    received_at: '2026-07-10T08:00:00.000Z',
    question: 'Old first turn'
  });
  const oldSecond = conversationTurn({
    conversation_id: conversationId,
    id: 'old-second',
    received_at: '2026-07-10T09:00:00.000Z',
    question: 'Old second turn'
  });
  const scopedOlder = conversationTurn({
    conversation_id: conversationId,
    id: 'old-second',
    received_at: '2026-07-10T09:00:00.000Z',
    question: 'Old second turn'
  });
  const newFirst = conversationTurn({
    conversation_id: conversationId,
    id: 'new-first',
    received_at: '2026-07-10T10:00:00.000Z',
    question: 'First post-upgrade turn'
  });
  const newSecond = conversationTurn({
    conversation_id: conversationId,
    id: 'new-second',
    received_at: '2026-07-10T11:00:00.000Z',
    question: 'Second post-upgrade turn'
  });
  const scopedTurns = [scopedOlder, newFirst, newSecond];
  const legacyTurns = [oldFirst, oldSecond, newFirst];
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        const values = command.input.ExpressionAttributeValues;
        const partition = values[':pk'].S;
        const records = partition === `CONV#${conversationId}#${scopeKey}`
          ? scopedTurns
          : partition === `CONV#${conversationId}`
            ? legacyTurns
            : assert.fail(`unexpected conversation partition: ${partition}`);
        const after = values[':after']?.S;
        const ordered = records
          .filter(turn => !after || `TURN#${turn.received_at}#${turn.id}` > after)
          .sort((left, right) => (
            `TURN#${left.received_at}#${left.id}`
              .localeCompare(`TURN#${right.received_at}#${right.id}`)
          ));
        const page = ordered.slice(0, command.input.Limit);
        return {
          Items: page.map(dynamoConversationTurnItem),
          ...(ordered.length > page.length
            ? {
                LastEvaluatedKey: {
                  pk: values[':pk'],
                  sk: { S: `TURN#${page.at(-1).received_at}#${page.at(-1).id}` }
                }
              }
            : {})
        };
      }
    }),
    ensure: async () => {}
  });

  const firstPage = await conversations.get({
    conversation_id: conversationId,
    auth_context: scopedIdentity(),
    exact_identity_scope: true,
    page_direction: 'forward',
    limit: 2
  });
  const secondPage = await conversations.get({
    conversation_id: conversationId,
    auth_context: scopedIdentity(),
    exact_identity_scope: true,
    page_direction: 'forward',
    cursor: firstPage.pagination.next_cursor,
    limit: 2
  });
  const complete = await conversations.get({
    conversation_id: conversationId,
    auth_context: scopedIdentity(),
    exact_identity_scope: true
  });

  assert.deepEqual(firstPage.turns.map(turn => turn.id), ['old-first', 'old-second']);
  assert.equal(firstPage.pagination.has_more, true);
  assert.deepEqual(secondPage.turns.map(turn => turn.id), ['new-first', 'new-second']);
  assert.equal(secondPage.pagination.has_more, false);
  assert.deepEqual(complete.turns.map(turn => turn.id), [
    'old-first', 'old-second', 'new-first', 'new-second'
  ]);
});

test('DynamoDB conversation memory reads only the latest bounded turns', async () => {
  const conversationId = 'conversation_bounded_memory';
  const turns = Array.from({ length: 30 }, (_, index) => conversationTurn({
    conversation_id: conversationId,
    id: `turn_${String(index).padStart(3, '0')}`,
    received_at: `2026-07-09T12:${String(Math.floor(index / 60)).padStart(2, '0')}:${String(index % 60).padStart(2, '0')}.000Z`,
    question: `Question ${String(index).padStart(3, '0')}`
  }));
  const queryInputs = [];
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        queryInputs.push(command.input);
        return {
          Items: turns.slice(-20).reverse().map(dynamoConversationTurnItem),
          LastEvaluatedKey: { pk: { S: `CONV#${conversationId}` }, sk: { S: 'older-turns' } }
        };
      }
    }),
    ensure: async () => {}
  });

  const detail = await conversations.get({
    conversation_id: conversationId,
    auth_context: scopedIdentity(),
    exact_identity_scope: true,
    limit: 20
  });

  assert.equal(queryInputs.length, 1);
  assert.equal(queryInputs[0].Limit, 20);
  assert.equal(queryInputs[0].ScanIndexForward, false);
  assert.equal(queryInputs.every(input => input.ConsistentRead === true), true);
  assert.equal(
    queryInputs[0].ExpressionAttributeValues[':pk'].S,
    `CONV#${conversationId}#t=tenant_example#a=acct_demo#u=user_ops`
  );
  assert.equal(detail.turns.length, 20);
  assert.equal(detail.turns[0].question, 'Question 010');
  assert.equal(detail.turns.at(-1).question, 'Question 029');
});

test('DynamoDB conversation memory continues past other identities in a legacy partition', async () => {
  const conversationId = 'conversation_shared_legacy';
  const ownTurns = Array.from({ length: 20 }, (_, index) => conversationTurn({
    conversation_id: conversationId,
    id: `own_turn_${String(index).padStart(2, '0')}`,
    received_at: `2026-07-09T12:${String(index).padStart(2, '0')}:00.000Z`,
    question: `Own question ${index}`
  }));
  const otherTurns = Array.from({ length: 20 }, (_, index) => conversationTurn({
    conversation_id: conversationId,
    id: `other_turn_${String(index).padStart(2, '0')}`,
    identity_scope: scopedIdentity({ user_id: 'user_other' }),
    received_at: `2026-07-09T13:${String(index).padStart(2, '0')}:00.000Z`,
    question: `Other question ${index}`
  }));
  let legacyPage = 0;
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        const pk = command.input.ExpressionAttributeValues[':pk'].S;
        if (pk.endsWith('#t=tenant_example#a=acct_demo#u=user_ops')) {
          return { Items: [] };
        }
        assert.equal(pk, `CONV#${conversationId}`);
        assert.equal(command.input.Limit, 20);
        legacyPage += 1;
        return legacyPage === 1
          ? {
              Items: otherTurns.map(dynamoConversationTurnItem),
              LastEvaluatedKey: {
                pk: { S: `CONV#${conversationId}` },
                sk: { S: 'TURN#legacy-page-2' }
              }
            }
          : { Items: ownTurns.slice().reverse().map(dynamoConversationTurnItem) };
      }
    }),
    ensure: async () => {}
  });

  const detail = await conversations.get({
    conversation_id: conversationId,
    auth_context: scopedIdentity(),
    exact_identity_scope: true,
    limit: 20
  });

  assert.equal(legacyPage, 2);
  assert.equal(detail.turns.length, 20);
  assert.equal(detail.turns[0].question, 'Own question 0');
  assert.equal(detail.turns.at(-1).question, 'Own question 19');
  assert.doesNotMatch(JSON.stringify(detail), /Other question/);
});

test('DynamoDB conversation detail enforces a request-wide read budget without a caller limit', async () => {
  const totalTurns = 10_001;
  const sample = conversationTurn({ conversation_id: 'conversation_large_detail' });
  let offset = 0;
  let queryCount = 0;
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        queryCount += 1;
        const count = Math.min(command.input.Limit, totalTurns - offset);
        const pageOffset = offset;
        offset += count;
        return {
          Items: Array.from({ length: count }, (_, index) => ({
            turn_json: { S: JSON.stringify({
              ...sample,
              id: `turn_${pageOffset + index}`,
              received_at: `2026-08-03T10:00:${String((pageOffset + index) % 60).padStart(2, '0')}.000Z`
            }) }
          })),
          ...(offset < totalTurns
            ? { LastEvaluatedKey: { pk: command.input.ExpressionAttributeValues[':pk'], sk: { S: `TURN#${offset}` } } }
            : {})
        };
      }
    }),
    ensure: async () => {}
  });

  await assert.rejects(
    () => conversations.get({
      conversation_id: 'conversation_large_detail',
      auth_context: scopedIdentity(),
      exact_identity_scope: true
    }),
    error => error.code === 'conversation_history_query_too_large' && error.statusCode === 503
  );
  assert.ok(queryCount > 10);
  assert.ok(offset < totalTurns);
});

test('DynamoDB broad conversation list applies cursors at storage and skips prior conversations', async () => {
  const turns = [
    conversationTurn({
      conversation_id: 'conversation_latest',
      id: 'turn_latest',
      received_at: '2026-08-03T10:00:00.000Z'
    }),
    conversationTurn({
      conversation_id: 'conversation_next',
      id: 'turn_next',
      received_at: '2026-08-03T09:00:00.000Z'
    }),
    conversationTurn({
      conversation_id: 'conversation_latest',
      id: 'turn_latest_old',
      received_at: '2026-08-03T08:00:00.000Z'
    })
  ];
  const queryInputs = [];
  const client = createConversationListFakeClient(turns, queryInputs);
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => client,
    ensure: async () => {}
  });

  const first = await conversations.list({
    auth_context: scopedIdentity(),
    exact_identity_scope: false,
    limit: 1
  });
  assert.equal(first.conversations[0].conversation_id, 'conversation_latest');
  assert.equal(first.pagination.total_available, null);
  assert.equal(first.pagination.has_more, true);
  const firstIndexQuery = queryInputs.find(input => (
    input.ExpressionAttributeValues[':pk'].S.startsWith('CONVL#')
  ));
  assert.equal(firstIndexQuery.Limit, 2);
  assert.equal(firstIndexQuery.KeyConditionExpression, 'pk = :pk AND begins_with(sk, :prefix)');

  const second = await conversations.list({
    auth_context: scopedIdentity(),
    exact_identity_scope: false,
    cursor: first.pagination.next_cursor,
    limit: 1
  });
  assert.deepEqual(
    second.conversations.map(item => item.conversation_id),
    ['conversation_next'],
    JSON.stringify({ cursor: first.pagination.next_cursor, second, queries: queryInputs }, null, 2)
  );
  assert.equal(second.pagination.has_more, false);
  const paginatedListQuery = queryInputs
    .filter(input => input.ExpressionAttributeValues[':pk'].S.startsWith('CONVL#'))
    .at(-1);
  assert.equal(paginatedListQuery.KeyConditionExpression, 'pk = :pk AND sk < :before');
  assert.equal(
    paginatedListQuery.ExpressionAttributeValues[':before'].S,
    'CONV#TURN#2026-08-03T10:00:00.000Z#turn_latest#conversation_latest'
  );
});

test('DynamoDB broad conversation list migrates legacy turns once then reads the bounded summary index', async () => {
  const turns = [
    conversationTurn({
      conversation_id: 'conversation_cached',
      id: 'turn_cached_first',
      received_at: '2026-08-03T08:00:00.000Z',
      question: 'First question',
      answer: 'First answer'
    }),
    conversationTurn({
      conversation_id: 'conversation_cached',
      id: 'turn_cached_latest',
      received_at: '2026-08-03T10:00:00.000Z',
      question: 'Latest question',
      answer: 'Latest answer'
    })
  ];
  const queryInputs = [];
  const updateInputs = [];
  const client = createConversationListFakeClient(turns, queryInputs, updateInputs);
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => client,
    ensure: async () => {}
  });

  const first = await conversations.list({ auth_context: scopedIdentity(), exact_identity_scope: false });
  assert.equal(first.conversations[0].title, 'Latest question');
  assert.equal(first.conversations[0].summary, 'Latest answer');
  assert.equal(first.conversations[0].turn_count, 2);
  assert.ok(queryInputs.some(input => input.ExpressionAttributeValues[':pk'].S.startsWith('CONVS#')));
  assert.ok(queryInputs.some(input => input.ExpressionAttributeValues[':pk'].S.startsWith('CONVL#')));
  assert.equal(updateInputs.some(input => input.UpdateExpression.includes('first_turn_json =')), false);
  assert.ok(updateInputs.some(input => input.UpdateExpression.includes('REMOVE first_turn_json')));

  turns.splice(turns.findIndex(turn => turn.id === 'turn_cached_first'), 1);
  client.setIndexedTurnCount('conversation_cached', 99);
  queryInputs.length = 0;
  const second = await conversations.list({ auth_context: scopedIdentity(), exact_identity_scope: false });
  assert.equal(second.conversations[0].title, 'Latest question');
  assert.equal(second.conversations[0].summary, 'Latest answer');
  assert.equal(second.conversations[0].turn_count, 1);
  assert.equal(queryInputs.some(input => input.ExpressionAttributeValues[':pk'].S.startsWith('CONVS#')), false);
  assert.ok(queryInputs.some(input => input.ExpressionAttributeValues[':pk'].S.startsWith('CONVL#')));
  assert.ok(queryInputs.some(input => input.ExpressionAttributeValues[':pk'].S.startsWith('CONV#')));
});

test('DynamoDB conversation pagination advances past expired summary rows', async () => {
  const turns = [
    conversationTurn({
      conversation_id: 'conversation_oldest_live',
      id: 'turn_oldest_live',
      received_at: '2026-08-03T08:00:00.000Z',
      question: 'Oldest retained question',
      answer: 'Oldest retained answer'
    }),
    conversationTurn({
      conversation_id: 'conversation_older_live',
      id: 'turn_older_live',
      received_at: '2026-08-03T09:00:00.000Z',
      question: 'Older retained question',
      answer: 'Older retained answer'
    }),
    conversationTurn({
      conversation_id: 'conversation_newer_expired',
      id: 'turn_newer_expired',
      received_at: '2026-08-03T10:00:00.000Z',
      question: 'Expired question',
      answer: 'Expired answer'
    })
  ];
  const client = createConversationListFakeClient(turns);
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => client,
    ensure: async () => {}
  });

  await conversations.list({ auth_context: scopedIdentity(), limit: 10 });
  turns.splice(turns.findIndex(turn => turn.conversation_id === 'conversation_newer_expired'), 1);

  const page = await conversations.list({ auth_context: scopedIdentity(), limit: 1 });
  assert.deepEqual(page.conversations.map(item => item.conversation_id), ['conversation_older_live']);
  assert.equal(page.pagination.returned, 1);
  assert.equal(page.pagination.has_more, true);
  assert.equal(typeof page.pagination.next_cursor, 'string');

  const nextPage = await conversations.list({
    auth_context: scopedIdentity(),
    limit: 1,
    cursor: page.pagination.next_cursor
  });
  assert.deepEqual(nextPage.conversations.map(item => item.conversation_id), ['conversation_oldest_live']);
  assert.equal(nextPage.pagination.has_more, false);
});

test('DynamoDB broad conversation list rebuilds summaries from authorized turns after index collisions', async () => {
  const foreignIdentity = scopedIdentity({
    tenant_id: 'acme',
    account_id: 'shop#u=other',
    user_id: 'victim'
  });
  const requesterIdentity = scopedIdentity({
    tenant_id: 'acme',
    account_id: 'shop',
    user_id: 'other#u=victim'
  });
  const turns = [
    conversationTurn({
      conversation_id: 'shared-conversation',
      id: 'foreign-latest',
      received_at: '2026-08-03T10:00:00.000Z',
      identity_scope: foreignIdentity,
      question: 'Other customer secret question',
      answer: 'Other customer secret answer'
    }),
    conversationTurn({
      conversation_id: 'shared-conversation',
      id: 'requester-turn',
      received_at: '2026-08-03T09:00:00.000Z',
      identity_scope: requesterIdentity,
      question: 'My support question',
      answer: 'My support answer'
    })
  ];
  const client = createConversationListFakeClient(turns);
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => client,
    ensure: async () => {}
  });

  const listed = await conversations.list({
    auth_context: requesterIdentity,
    exact_identity_scope: false
  });

  assert.equal(listed.conversations.length, 1);
  assert.equal(listed.conversations[0].question, 'My support question');
  assert.equal(listed.conversations[0].answer_preview, 'My support answer');
  assert.equal(listed.conversations[0].turn_count, 1);
  assert.doesNotMatch(JSON.stringify(listed), /Other customer secret/u);
});

test('DynamoDB exact conversation list does not trust colliding summary-index or marker keys', async () => {
  const otherIdentity = scopedIdentity({
    tenant_id: 'acme',
    account_id: 'shop#u=other',
    user_id: 'victim'
  });
  const requesterIdentity = scopedIdentity({
    tenant_id: 'acme',
    account_id: 'shop',
    user_id: 'other#u=victim'
  });
  const turns = [
    conversationTurn({
      conversation_id: 'shared-conversation',
      id: 'other-user-latest',
      received_at: '2026-08-03T10:00:00.000Z',
      identity_scope: otherIdentity,
      question: 'Other customer secret question',
      answer: 'Other customer secret answer'
    }),
    conversationTurn({
      conversation_id: 'shared-conversation',
      id: 'requester-turn',
      received_at: '2026-08-03T09:00:00.000Z',
      identity_scope: requesterIdentity,
      question: 'My support question',
      answer: 'My support answer'
    })
  ];
  const queryInputs = [];
  const client = createConversationListFakeClient(turns, queryInputs);
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => client,
    ensure: async () => {}
  });

  const listed = await conversations.list({
    auth_context: requesterIdentity,
    exact_identity_scope: true
  });

  assert.equal(listed.conversations.length, 1);
  assert.equal(listed.conversations[0].question, 'My support question');
  assert.equal(listed.conversations[0].answer_preview, 'My support answer');
  assert.doesNotMatch(JSON.stringify(listed), /Other customer secret/u);
  assert.ok(queryInputs.some(input => /^CONVL#x=v2=/u.test(input.ExpressionAttributeValues[':pk'].S)));
  assert.ok(queryInputs.some(input => input.ExpressionAttributeValues[':pk'].S.startsWith('CONVS#')));
});

test('DynamoDB exact conversation listing repairs turns committed after migration completed', async () => {
  const identity = scopedIdentity();
  const turns = [conversationTurn({
    conversation_id: 'conversation_before_marker',
    id: 'turn_before_marker',
    received_at: '2026-08-03T09:00:00.000Z',
    identity_scope: identity,
    question: 'Before marker repair',
    answer: 'Earlier answer'
  })];
  const client = createConversationListFakeClient(turns);
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => client,
    ensure: async () => {}
  });
  const request = { auth_context: identity, exact_identity_scope: true };

  await conversations.list(request);
  turns.push(conversationTurn({
    conversation_id: 'conversation_after_marker',
    id: 'turn_after_marker',
    received_at: '2026-08-03T10:00:00.000Z',
    identity_scope: identity,
    question: 'After marker repair',
    answer: 'Recovered from the committed turn index'
  }));

  const listed = await conversations.list(request);
  assert.deepEqual(
    listed.conversations.map(conversation => conversation.conversation_id),
    ['conversation_after_marker', 'conversation_before_marker']
  );
  assert.equal(listed.conversations[0].answer_preview, 'Recovered from the committed turn index');
});

test('conversation index migration markers use opaque keys and configured retention TTL', async () => {
  const identity = scopedIdentity({
    tenant_id: 'tenant-sensitive',
    account_id: 'account-sensitive',
    user_id: 'user-sensitive'
  });
  const migrationUpdates = [];
  const conversations = createDynamoDbConversationStorePort({
    config: {
      runtimeTable: 'assistant-runtime-test',
      retentionDays: 30
    },
    getClient: () => ({
      async send(command) {
        if (command instanceof GetItemCommand) return {};
        if (command instanceof QueryCommand) return { Items: [] };
        if (command instanceof UpdateItemCommand) {
          migrationUpdates.push(command.input);
          return {};
        }
        assert.fail(`unexpected migration command: ${command.constructor.name}`);
      }
    }),
    ensure: async () => {}
  });

  const result = await conversations.list({ auth_context: identity });

  assert.deepEqual(result.conversations, []);
  assert.ok(migrationUpdates.length > 0);
  const nowSeconds = Math.floor(Date.now() / 1_000);
  for (const update of migrationUpdates) {
    assert.match(update.Key.pk.S, /^CONVMIG#[a-f0-9]{64}$/u);
    assert.doesNotMatch(update.Key.pk.S, /tenant-sensitive|account-sensitive|user-sensitive/u);
    assert.match(update.UpdateExpression, /expires_at = :expires_at/u);
    const expiresAt = Number(update.ExpressionAttributeValues[':expires_at'].N);
    assert.ok(expiresAt >= nowSeconds + 30 * 86_400 - 2);
    assert.ok(expiresAt <= nowSeconds + 30 * 86_400 + 2);
  }
});

test('DynamoDB exact conversation list reconciles retained turn counts with collision-safe summaries', async () => {
  const queryInputs = [];
  const summaries = Array.from({ length: 51 }, (_, index) => {
    const receivedAt = new Date(Date.UTC(2026, 7, 3, 0, index)).toISOString();
    const id = `turn_${index}`;
    const conversationId = `conversation_${index}`;
    const latestSortKey = `TURN#${receivedAt}#${id}`;
    return {
      conversation_id: { S: conversationId },
      sk: { S: `CONV#${latestSortKey}#${encodeURIComponent(conversationId)}` },
      summary_json: { S: JSON.stringify({
        id,
        title: `Question ${index}`,
        question: `Question ${index}`,
        summary: `Answer ${index}`,
        answer_preview: `Answer ${index}`,
        updated_at: receivedAt,
        created_at: receivedAt,
        turn_count: 200
      }) }
    };
  }).reverse();
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        if (command instanceof GetItemCommand) {
          assert.match(command.input.Key.pk.S, /^CONVMIG#[a-f0-9]{64}$/u);
          return { Item: {
            ...command.input.Key,
            migration_complete: { S: 'true' },
            last_sort_key: { S: 'TURN#9999-12-31T23:59:59.999Z#end' }
          } };
        }
        assert.ok(command instanceof QueryCommand);
        const pk = command.input.ExpressionAttributeValues[':pk'].S;
        queryInputs.push(command.input);
        if (pk.startsWith('CONVL#')) {
          assert.match(pk, /^CONVL#x=v2=/u);
          assert.equal(command.input.Limit, 51);
          return { Items: summaries };
        }
        if (pk.startsWith('CONVS#')) return { Items: [] };
        assert.match(pk, /^CONV#conversation_\d+(?:#|$)/u);
        const conversationId = pk.split('#')[1];
        const summary = summaries.find(item => item.conversation_id.S === conversationId);
        const summaryValue = JSON.parse(summary.summary_json.S);
        const turn = {
          ...summaryValue,
          conversation_id: conversationId,
          received_at: summaryValue.updated_at,
          identity_scope: scopedIdentity(),
          question: summaryValue.question,
          answer: summaryValue.summary
        };
        return { Items: [{ turn_json: { S: JSON.stringify(turn) } }] };
      }
    }),
    ensure: async () => {}
  });

  const listed = await conversations.list({
    auth_context: scopedIdentity(),
    exact_identity_scope: true,
    limit: 50
  });

  assert.equal(listed.conversations.length, 50);
  assert.equal(listed.pagination.has_more, true);
  assert.equal(queryInputs.filter(input => input.ExpressionAttributeValues[':pk'].S.startsWith('CONVL#')).length, 1);
  assert.equal(queryInputs.filter(input => input.ExpressionAttributeValues[':pk'].S.startsWith('CONV#')).length, 100);
  assert.equal(listed.conversations.every(conversation => conversation.turn_count === 1), true);
});

test('DynamoDB exact conversation list paginates before the shared read budget is exhausted', async () => {
  const summaries = Array.from({ length: 51 }, (_, index) => {
    const receivedAt = new Date(Date.UTC(2026, 7, 4, 0, index)).toISOString();
    const id = `turn_${index}`;
    const conversationId = `conversation_${index}`;
    const latestSortKey = `TURN#${receivedAt}#${id}`;
    return {
      conversation_id: { S: conversationId },
      sk: { S: `CONV#${latestSortKey}#${encodeURIComponent(conversationId)}` },
      summary_json: { S: JSON.stringify({
        id,
        title: `Question ${index}`,
        question: `Question ${index}`,
        summary: `Answer ${index}`,
        answer_preview: `Answer ${index}`,
        updated_at: receivedAt,
        created_at: receivedAt,
        turn_count: 200
      }) }
    };
  }).reverse();
  const reads = [];
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        if (command instanceof GetItemCommand) {
          assert.match(command.input.Key.pk.S, /^CONVMIG#[a-f0-9]{64}$/u);
          return { Item: {
            ...command.input.Key,
            migration_complete: { S: 'true' },
            last_sort_key: { S: 'TURN#9999-12-31T23:59:59.999Z#end' }
          } };
        }
        assert.ok(command instanceof QueryCommand);
        const partition = command.input.ExpressionAttributeValues[':pk'].S;
        if (partition.startsWith('CONVL#')) {
          assert.equal(command.input.Limit, 51);
          const before = command.input.ExpressionAttributeValues[':before']?.S;
          const candidates = before
            ? summaries.filter(item => item.sk.S < before)
            : summaries;
          return { Items: candidates.slice(0, command.input.Limit) };
        }
        if (partition.startsWith('CONVS#')) return { Items: [] };
        reads.push(partition);
        const conversationId = partition.match(/^CONV#(conversation_\d+)/u)?.[1];
        assert.ok(conversationId, partition);
        const summary = summaries.find(item => item.conversation_id.S === conversationId);
        const latest = JSON.parse(summary.summary_json.S);
        const turns = Array.from({ length: 200 }, (_, turnIndex) => ({
          ...latest,
          id: turnIndex === 199 ? latest.id : `turn_${conversationId}_${turnIndex}`,
          conversation_id: conversationId,
          received_at: new Date(Date.parse(latest.updated_at) - (199 - turnIndex) * 1_000).toISOString(),
          identity_scope: scopedIdentity(),
          question: `Question ${conversationId}`,
          answer: `Answer ${conversationId}`
        }));
        const offset = Number(command.input.ExclusiveStartKey?.sk?.S) || 0;
        const end = Math.min(turns.length, offset + command.input.Limit);
        return {
          Items: turns.slice(offset, end).map(turn => ({ turn_json: { S: JSON.stringify(turn) } })),
          ...(end < turns.length ? {
            LastEvaluatedKey: {
              pk: { S: partition },
              sk: { S: String(end) }
            }
          } : {})
        };
      }
    }),
    ensure: async () => {}
  });

  const pages = [];
  let cursor;
  for (let pageIndex = 0; pageIndex < 3; pageIndex += 1) {
    const listed = await conversations.list({
      auth_context: scopedIdentity(),
      exact_identity_scope: true,
      limit: 50,
      ...(cursor ? { cursor } : {})
    });
    pages.push(listed);
    if (!listed.pagination.has_more) break;
    cursor = listed.pagination.next_cursor;
  }

  assert.deepEqual(pages.map(page => page.conversations.length), [24, 24, 3]);
  assert.equal(pages.every(page => page.conversations.every(conversation => conversation.turn_count === 200)), true);
  assert.deepEqual(pages.map(page => page.pagination.has_more), [true, true, false]);
  const ids = pages.flatMap(page => page.conversations.map(conversation => conversation.conversation_id));
  assert.equal(new Set(ids).size, 51);
  assert.equal(ids.length, 51);
  assert.equal(reads.filter(partition => partition.startsWith('CONV#')).length, 106);
});

test('DynamoDB run idempotency keys preserve delimiter-containing identity boundaries', async () => {
  const items = new Map();
  const client = {
    async send(command) {
      if (command instanceof GetItemCommand) {
        const key = `${command.input.Key.pk.S}|${command.input.Key.sk.S}`;
        return { Item: items.get(key) };
      }
      assert.ok(command instanceof TransactWriteItemsCommand);
      const puts = command.input.TransactItems.map(transaction => transaction.Put.Item);
      if (puts.some(item => items.has(`${item.pk.S}|${item.sk.S}`))) {
        throw Object.assign(new Error('conditional conflict'), { name: 'TransactionCanceledException' });
      }
      for (const item of puts) items.set(`${item.pk.S}|${item.sk.S}`, item);
      return {};
    }
  };
  const runs = createDynamoDbRunStorePort({
    config: { runtimeTable: 'assistant-runtime-test', retentionDays: 30 },
    getClient: () => client,
    ensure: async () => {}
  });
  const firstIdentity = scopedIdentity({ tenant_id: 'a|b', account_id: 'c', user_id: 'same' });
  const secondIdentity = scopedIdentity({ tenant_id: 'a', account_id: 'b|c', user_id: 'same' });
  const input = identity => ({
    idempotency_key: 'same-request',
    caller: 'same-caller',
    identity_scope: identity,
    auth_context: identity,
    message: `private-${identity.tenant_id}-${identity.account_id}`
  });

  const first = await runs.create(input(firstIdentity));
  const legacyKey = createHash('sha256')
    .update('same-request|same-caller|scoped|a|b|c|same')
    .digest('hex');
  const firstRunItem = [...items.values()].find(item => item.pk.S === `RUN#${first.run.id}`);
  assert.ok(firstRunItem);
  items.set(`IDEMPOTENCY#${legacyKey}|RUN`, {
    pk: { S: `IDEMPOTENCY#${legacyKey}` },
    sk: { S: 'RUN' },
    run_id: { S: first.run.id }
  });
  const second = await runs.create(input(secondIdentity));
  const replayFirst = await runs.create(input(firstIdentity));
  const replaySecond = await runs.create(input(secondIdentity));

  assert.notEqual(first.run.id, second.run.id);
  assert.equal(second.reused, false);
  assert.equal(replayFirst.run.id, first.run.id);
  assert.equal(replayFirst.reused, true);
  assert.equal(replaySecond.run.id, second.run.id);
  assert.equal(replaySecond.reused, true);
  assert.equal(await runs.get(first.run.id, { auth_context: secondIdentity }), null);
});

test('DynamoDB legacy summary backfill redacts PII in the current and cached list response', async () => {
  const turns = [conversationTurn({
    conversation_id: 'conversation_pii_summary',
    id: 'turn_pii_summary',
    received_at: '2026-08-03T10:00:00.000Z',
    question: 'Contact alice.customer@example.com for help',
    answer: 'Use the support channel: bob.customer@example.com'
  })];
  const client = createConversationListFakeClient(turns);
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => client,
    ensure: async () => {}
  });

  const first = await conversations.list({ auth_context: scopedIdentity(), exact_identity_scope: false });
  const second = await conversations.list({ auth_context: scopedIdentity(), exact_identity_scope: false });
  for (const result of [first, second]) {
    assert.match(result.conversations[0].title, /\[redacted email\]/u);
    assert.match(result.conversations[0].summary, /\[redacted email\]/u);
    assert.doesNotMatch(JSON.stringify(result), /alice\.customer@example\.com|bob\.customer@example\.com/u);
  }
});

test('DynamoDB conversation writes keep the bounded list summary current', async () => {
  const queryInputs = [];
  const updateInputs = [];
  const client = createConversationListFakeClient([], queryInputs, updateInputs);
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => client,
    ensure: async () => {}
  });
  const scope = scopedIdentity();
  for (const [id, received_at, message, reply] of [
    ['turn_written_first', '2026-08-03T08:00:00.000Z', 'Original title', 'Earlier answer'],
    ['turn_written_latest', '2026-08-03T10:00:00.000Z', 'Follow-up', 'Current answer']
  ]) {
    await conversations.recordTurn({
      id,
      received_at,
      input: {
        conversation_id: 'conversation_written',
        message,
        auth_context: scope,
        identity_scope: scope
      },
      answer: { reply, request_id: id, intent: 'support' }
    });
  }
  await conversations.recordTurn({
    id: 'turn_written_first',
    received_at: '2026-08-03T08:00:00.000Z',
    input: {
      conversation_id: 'conversation_written',
      message: 'Original title',
      auth_context: scope,
      identity_scope: scope
    },
    answer: { reply: 'Earlier answer', request_id: 'turn_written_first', intent: 'support' }
  });

  const listed = await conversations.list({ auth_context: scope, exact_identity_scope: false });
  assert.equal(listed.conversations[0].conversation_id, 'conversation_written');
  assert.equal(listed.conversations[0].title, 'Follow-up');
  assert.equal(listed.conversations[0].summary, 'Current answer');
  assert.equal(listed.conversations[0].turn_count, 2);
  assert.equal(listed.conversations[0].id, 'turn_written_latest');
  assert.ok(queryInputs.some(input => input.ExpressionAttributeValues[':pk'].S.startsWith('CONV#')));
  assert.equal(updateInputs.some(input => input.UpdateExpression.includes('first_turn_json =')), false);
  assert.ok(updateInputs.some(input => input.UpdateExpression.includes('REMOVE first_turn_json')));
});

test('DynamoDB conversation list fails closed when filters exceed its scan budget', async () => {
  const totalTurns = 20_001;
  let offset = 0;
  let queryCount = 0;
  const turns = Array.from({ length: totalTurns }, (_, index) => conversationTurn({
    conversation_id: 'conversation_long',
    id: `turn_${String(totalTurns - index).padStart(5, '0')}`,
    received_at: `2026-08-03T${String(Math.floor((totalTurns - index) / 3600)).padStart(2, '0')}:${String(Math.floor((totalTurns - index) / 60) % 60).padStart(2, '0')}:${String((totalTurns - index) % 60).padStart(2, '0')}.000Z`,
    question: 'irrelevant history'
  }));
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        if (command instanceof GetItemCommand) return {};
        if (command instanceof UpdateItemCommand) return {};
        const pk = command.input.ExpressionAttributeValues[':pk'].S;
        if (!pk.startsWith('CONVS#')) {
          const latest = turns[0];
          return { Items: [dynamoConversationTurnItem(latest)] };
        }
        queryCount += 1;
        const limit = command.input.Limit;
        assert.ok(limit > 0 && limit <= 2);
        const before = command.input.ExpressionAttributeValues[':before']?.S;
        const available = turns
          .filter(turn => !before || `TURN#${turn.received_at}#${turn.id}` < before)
          .sort((left, right) => (
            `TURN#${right.received_at}#${right.id}`
              .localeCompare(`TURN#${left.received_at}#${left.id}`)
          ));
        const selected = available.slice(0, limit);
        offset += selected.length;
        return {
          Items: selected.map(dynamoConversationTurnItem),
          ...(available.length > selected.length
            ? { LastEvaluatedKey: { pk: command.input.ExpressionAttributeValues[':pk'], sk: { S: `TURN#${offset}` } } }
            : {})
        };
      }
    }),
    ensure: async () => {}
  });

  await assert.rejects(
    () => conversations.list({
      auth_context: scopedIdentity(),
      exact_identity_scope: true,
      limit: 1,
      q: 'not present'
    }),
    error => error.code === 'conversation_history_query_too_large' && error.statusCode === 503
  );
  assert.ok(offset >= 6_000);
  assert.ok(queryCount >= 3_000);
});

test('DynamoDB conversation insights fail closed at the request read budget', async () => {
  const totalTurns = 10_001;
  const turns = Array.from({ length: totalTurns }, (_, index) => conversationTurn({
    conversation_id: `conversation_${String(index).padStart(5, '0')}`,
    id: `turn_${String(index).padStart(5, '0')}`,
    received_at: new Date(Date.UTC(2026, 7, 3, 0, index)).toISOString(),
    question: `Question ${index}`
  }));
  let readCount = 0;
  let queryCount = 0;
  const conversations = createDynamoDbConversationStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        assert.ok(command instanceof QueryCommand);
        const pk = command.input.ExpressionAttributeValues[':pk'].S;
        assert.match(pk, /^CONVS#/u);
        const limit = command.input.Limit;
        assert.ok(Number.isInteger(limit) && limit > 0 && limit <= 200);
        queryCount += 1;
        const exclusiveStart = command.input.ExclusiveStartKey?.sk?.S || '';
        const available = turns
          .filter(turn => !exclusiveStart
            || `TURN#${turn.received_at}#${turn.id}` < exclusiveStart)
          .sort((left, right) => (
            `TURN#${right.received_at}#${right.id}`
              .localeCompare(`TURN#${left.received_at}#${left.id}`)
          ));
        const selected = available.slice(0, limit);
        readCount += selected.length;
        return {
          Items: selected.map(dynamoConversationTurnItem),
          ...(available.length > selected.length
            ? {
                LastEvaluatedKey: {
                  pk: command.input.ExpressionAttributeValues[':pk'],
                  sk: { S: `TURN#${selected.at(-1).received_at}#${selected.at(-1).id}` }
                }
              }
            : {})
        };
      }
    }),
    ensure: async () => {}
  });

  await assert.rejects(
    () => conversations.insights({ auth_context: scopedIdentity() }),
    error => error.code === 'conversation_history_query_too_large' && error.statusCode === 503
  );
  assert.ok(queryCount > 1);
  assert.ok(readCount >= 9_900 && readCount <= 10_000);
  assert.ok(readCount < totalTurns);
});

test('DynamoDB scoped list and insights use Query instead of table Scan', async () => {
  const sent = [];
  const turn = conversationTurn({
    conversation_id: 'sess_scope_query',
    session_id: 'sess_scope_query',
    question: 'Invoice scoped query'
  });
  const event = {
    schema_version: 'assistant.event.v1',
    id: 'evt_scope_query',
    received_at: '2026-07-09T12:00:00.000Z',
    event_type: 'assistant.answer',
    session_id: 'sess_scope_query',
    identity_scope: scopedIdentity()
  };
  const fakeClient = {
    async send(command) {
      sent.push(command);
      assert.equal(command instanceof ScanCommand, false, 'scoped runtime list must not Scan the runtime table');
      if (command instanceof GetItemCommand) return {};
      if (command instanceof UpdateItemCommand) return {};
      assert.equal(command instanceof QueryCommand, true);
      const pk = command.input.ExpressionAttributeValues[':pk'].S;
      if (pk === 'EVENTS#t=tenant_example#a=acct_demo#u=user_ops') {
        return { Items: [{ event_json: { S: JSON.stringify(event) } }] };
      }
      if (pk === 'CONVS#t=tenant_example#a=acct_demo#u=user_ops') {
        return {
          Items: [{
            sk: { S: `TURN#${turn.received_at}#${turn.id}` },
            turn_json: { S: JSON.stringify(turn) }
          }]
        };
      }
      if (pk.startsWith('CONV#')) {
        return {
          Items: [{
            sk: { S: `TURN#${turn.received_at}#${turn.id}` },
            turn_json: { S: JSON.stringify(turn) }
          }]
        };
      }
      return { Items: [] };
    }
  };
  const state = {
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => fakeClient,
    ensure: async () => {}
  };
  const events = createDynamoDbEventStorePort(state);
  const conversations = createDynamoDbConversationStorePort(state);

  const listedEvents = await events.list({ auth_context: scopedIdentity(), limit: 10 });
  const listedConversations = await conversations.list({ auth_context: scopedIdentity(), q: 'invoice', limit: 10 });
  const insights = await conversations.insights({ auth_context: scopedIdentity(), limit: 10 });

  assert.equal(listedEvents.events.length, 1);
  assert.equal(listedConversations.conversations.length, 1);
  assert.equal(insights.totals.turns, 1);
  assert.equal(sent.some(command => command instanceof ScanCommand), false);
  assert.ok(sent.filter(command => command instanceof QueryCommand).length >= 9);
});

test('DynamoDB event listing stops at its configured read ceiling', async () => {
  const totalEvents = 10_001;
  let offset = 0;
  let queryCount = 0;
  const events = createDynamoDbEventStorePort({
    config: { runtimeTable: 'assistant-runtime-test' },
    getClient: () => ({
      async send(command) {
        assert.equal(command instanceof QueryCommand, true);
        queryCount += 1;
        offset = Number(command.input.ExclusiveStartKey?.sk?.S || 0);
        const limit = command.input.Limit;
        const selected = Array.from({ length: Math.min(limit, totalEvents - offset) }, (_, index) => ({
          event_json: { S: JSON.stringify({
            id: `event_${offset + index}`,
            received_at: new Date(1_800_000_000_000 - (offset + index)).toISOString(),
            identity_scope: scopedIdentity()
          }) }
        }));
        offset += selected.length;
        return {
          Items: selected,
          ...(offset < totalEvents ? { LastEvaluatedKey: { pk: { S: 'EVENTS#scope' }, sk: { S: String(offset) } } } : {})
        };
      }
    }),
    ensure: async () => {}
  });

  await assert.rejects(
    () => events.list({ auth_context: scopedIdentity(), limit: 10 }),
    error => error.code === 'conversation_history_query_too_large' && error.statusCode === 503
  );
  assert.ok(queryCount > 1);
  assert.ok(offset < totalEvents);
});

test('in-repo DynamoDB HTTP fixture supports real SDK condition and persistence behavior', async () => {
  const { startInMemoryDynamoDbServer } = await import(
    '../fixtures/inMemoryDynamoDbServer.mjs'
  );
  const service = await startInMemoryDynamoDbServer();
  const client = new DynamoDBClient({
    region,
    endpoint: service.endpoint,
    credentials: localCredentials
  });
  const tableName = uniqueTableName('assistant-fixture-contract');

  try {
    await client.send(new CreateTableCommand({
      TableName: tableName,
      AttributeDefinitions: [
        { AttributeName: 'pk', AttributeType: 'S' },
        { AttributeName: 'sk', AttributeType: 'S' }
      ],
      KeySchema: [
        { AttributeName: 'pk', KeyType: 'HASH' },
        { AttributeName: 'sk', KeyType: 'RANGE' }
      ],
      BillingMode: 'PAY_PER_REQUEST'
    }));
    await client.send(new PutItemCommand({
      TableName: tableName,
      Item: {
        pk: { S: 'PK#fixture' },
        sk: { S: 'SK#fixture' },
        entity_type: { S: 'fixture' },
        status: { S: 'processing' },
        reservation_token: { S: 'fixture-token' }
      },
      ConditionExpression: 'attribute_not_exists(pk)'
    }));
    await client.send(new TransactWriteItemsCommand({
      TransactItems: [{
        Update: {
          TableName: tableName,
          Key: {
            pk: { S: 'PK#fixture' },
            sk: { S: 'SK#fixture' }
          },
          UpdateExpression: 'SET #status = :completed, public_response_json = :response REMOVE reservation_token',
          ConditionExpression: 'reservation_token = :token AND #status = :processing',
          ExpressionAttributeNames: {
            '#status': 'status'
          },
          ExpressionAttributeValues: {
            ':completed': { S: 'completed' },
            ':processing': { S: 'processing' },
            ':response': { S: '{"ok":true}' },
            ':token': { S: 'fixture-token' }
          }
        }
      }]
    }));
    const stored = await client.send(new GetItemCommand({
      TableName: tableName,
      Key: {
        pk: { S: 'PK#fixture' },
        sk: { S: 'SK#fixture' }
      }
    }));

    assert.equal(stored.Item?.entity_type?.S, 'fixture');
    assert.equal(stored.Item?.status?.S, 'completed');
    assert.equal(stored.Item?.public_response_json?.S, '{"ok":true}');
    assert.equal(stored.Item?.reservation_token, undefined);
    await assert.rejects(
      () => client.send(new PutItemCommand({
        TableName: tableName,
        Item: {
          pk: { S: 'PK#fixture' },
          sk: { S: 'SK#fixture' }
        },
        ConditionExpression: 'attribute_not_exists(pk)'
      })),
      (error) => error?.name === 'ConditionalCheckFailedException'
    );
  } finally {
    client.destroy();
    await service.close();
  }
});

test('runtime DynamoDB battery persists runs, events, conversations, and scoped idempotency', async (t) => {
  if (!(await ensureLocalDynamoDb(t))) {
    return;
  }

  const runtimeTable = uniqueTableName('assistant-runtime');
  const config = loadConfig({
    WORKSPACE_ROOT: workspaceRoot,
    AGENT_PACKAGE_ROOT: packageRoot,
    AGENT_ENGINE: 'local',
    DYNAMODB_ENDPOINT: endpoint,
    DYNAMODB_REGION: region,
    DYNAMODB_RUNTIME_TABLE: runtimeTable,
    DYNAMODB_RETENTION_DAYS: '30',
    DYNAMODB_ACCESS_KEY_ID: localCredentials.accessKeyId,
    DYNAMODB_SECRET_ACCESS_KEY: localCredentials.secretAccessKey
  });
  const input = {
    idempotency_key: 'dynamodb-runtime-idempotency-key',
    caller: 'dashboard-customer-support-agent',
    request_id: 'req_dynamodb_runtime',
    message: 'Invoice problem',
    user: {
      email: 'customer@example.com'
    },
    conversation: {
      session_id: 'sess_dynamodb_runtime'
    },
    auth_context: scopedIdentity(),
    identity_scope: scopedIdentity()
  };

  const firstRuntime = createDefaultRuntime(config);
  const configureInfo = await firstRuntime.runs.configure({ reset: true });
  const first = await firstRuntime.runs.create(input);
  let executedRunInput;
  const completed = await firstRuntime.runs.execute(first.run, {
    askAssistant: async runInput => {
      executedRunInput = runInput;
      return {
        request_id: runInput.request_id,
        reply: 'dynamodb persisted ok',
        intent: 'invoice',
        mode: 'answer',
        needs_handoff: false
      };
    }
  });
  assert.equal(first.run.input.request_id, 'req_dynamodb_runtime');
  assert.equal(executedRunInput.request_id, 'req_dynamodb_runtime');
  assert.deepEqual(executedRunInput.auth_context, first.run.identity_scope);
  assert.deepEqual(executedRunInput.identity_scope, first.run.identity_scope);

  const duplicateCandidate = await firstRuntime.runs.create({
    ...input,
    request_id: 'req_dynamodb_duplicate_run',
    idempotency_key: 'dynamodb-duplicate-run-idempotency-key'
  });
  let duplicateExecutionCalls = 0;
  let markExecutionStarted;
  let finishExecution;
  const executionStarted = new Promise(resolve => { markExecutionStarted = resolve; });
  const executionGate = new Promise(resolve => { finishExecution = resolve; });
  const firstExecution = firstRuntime.runs.execute(duplicateCandidate.run, {
    async askAssistant(runInput) {
      duplicateExecutionCalls += 1;
      markExecutionStarted();
      await executionGate;
      return { request_id: runInput.request_id, reply: 'single execution result' };
    }
  });
  await executionStarted;
  const duplicateExecution = await firstRuntime.runs.execute(duplicateCandidate.run, {
    async askAssistant() {
      duplicateExecutionCalls += 1;
      return { reply: 'duplicate execution must not run' };
    }
  });
  assert.equal(duplicateExecution.status, 'running');
  finishExecution();
  const completedDuplicate = await firstExecution;
  assert.equal(completedDuplicate.status, 'succeeded');
  const repeatedExecution = await firstRuntime.runs.execute(duplicateCandidate.run, {
    async askAssistant() {
      duplicateExecutionCalls += 1;
      return { reply: 'completed runs must not rerun' };
    }
  });
  assert.equal(repeatedExecution.status, 'succeeded');
  assert.equal(duplicateExecutionCalls, 1);

  await firstRuntime.events.record({
    caller: 'node-test',
    auth_context: scopedIdentity(),
    event_type: 'assistant.answer',
    session_id: 'sess_dynamodb_runtime',
    run_id: completed.id,
    payload: {
      status: 'ok',
      apiKey: 'server_secret_hidden'
    }
  });
  await firstRuntime.conversations.recordTurn({
    input,
    answer: {
      request_id: 'req_dynamodb_runtime',
      reply: 'Invoice answer without secrets',
      intent: 'invoice',
      mode: 'answer',
      needs_handoff: false,
      tool_results: []
    }
  });

  const secondRuntime = createDefaultRuntime(config);
  await secondRuntime.runs.configure();
  const restored = await secondRuntime.runs.get(first.run.id, { auth_context: scopedIdentity() });
  const reused = await secondRuntime.runs.create(input);
  const otherCaller = await secondRuntime.runs.create({
    ...input,
    caller: 'sample-service-web-antd'
  });
  const events = await secondRuntime.events.list({
    auth_context: scopedIdentity(),
    session_id: 'sess_dynamodb_runtime',
    limit: 10
  });
  const otherTenantEvents = await secondRuntime.events.list({
    auth_context: scopedIdentity({ tenant_id: 'tnt_other' }),
    session_id: 'sess_dynamodb_runtime',
    limit: 10
  });
  const conversations = await secondRuntime.conversations.list({
    auth_context: scopedIdentity(),
    q: 'invoice',
    limit: 10
  });
  const otherUserConversations = await secondRuntime.conversations.list({
    auth_context: scopedIdentity({ user_id: 'user_other' }),
    q: 'invoice',
    limit: 10
  });
  const conversation = await secondRuntime.conversations.get({
    auth_context: scopedIdentity(),
    conversation_id: 'sess_dynamodb_runtime'
  });
  const insights = await secondRuntime.conversations.insights({
    auth_context: scopedIdentity(),
    limit: 10
  });
  const manifest = secondRuntime.describe();
  const runSlot = manifest.runtime_bundle.battery_slots.find((slot) => slot.slot === 'runs');
  const eventSlot = manifest.runtime_bundle.battery_slots.find((slot) => slot.slot === 'events');
  const conversationSlot = manifest.runtime_bundle.battery_slots.find((slot) => slot.slot === 'conversations');

  assert.equal(configureInfo.source, 'dynamodb-run-store');
  assert.equal(first.reused, false);
  assert.equal(restored.status, 'succeeded');
  assert.equal(restored.result.reply, 'dynamodb persisted ok');
  assert.equal(reused.reused, true);
  assert.equal(reused.run.id, first.run.id);
  assert.equal(otherCaller.reused, false);
  assert.notEqual(otherCaller.run.id, first.run.id);
  assert.equal(events.events.length, 1);
  assert.equal(events.events[0].run_id, completed.id);
  assert.equal(events.events[0].payload.apiKey, '[redacted]');
  assert.equal(otherTenantEvents.events.length, 0);
  assert.equal(conversations.conversations.length, 1);
  assert.equal(otherUserConversations.conversations.length, 0);
  assert.equal(conversation.turns.length, 1);
  assert.equal('needs_handoff' in conversations.conversations[0], false);
  assert.equal('needs_handoff' in conversation.turns[0], false);
  assert.equal('handoff' in conversation.turns[0], false);
  assert.equal('user' in conversation.turns[0], false);
  assert.doesNotMatch(JSON.stringify(conversation), /customer@example\.com/);
  assert.equal(insights.totals.turns, 1);
  assert.equal('needs_handoff' in insights.totals, false);
  assert.equal(runSlot.current_adapter, 'dynamodb-run-store');
  assert.equal(eventSlot.current_adapter, 'dynamodb-event-store');
  assert.equal(conversationSlot.current_adapter, 'dynamodb-conversation-store');
});

async function ensureLocalDynamoDb(t) {
  if (await localDynamoDbAvailable()) return true;
  const message = `local DynamoDB is not available at ${endpoint}`;
  if (requireLocalDynamoDb) assert.fail(message);
  t.skip(message);
  return false;
}

async function localDynamoDbAvailable() {
  const client = new DynamoDBClient({
    region,
    endpoint,
    credentials: localCredentials
  });
  try {
    await client.send(new ListTablesCommand({ Limit: 1 }));
    return true;
  } catch {
    return false;
  } finally {
    client.destroy();
  }
}

function uniqueTableName(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function scopedIdentity(overrides = {}) {
  return {
    schema_version: 'assistant.identity_scope.v2',
    tenant_id: 'tenant_example',
    account_id: 'acct_demo',
    user_id: 'user_ops',
    scoped: true,
    source: 'token_scope_binding',
    ...overrides
  };
}

function conversationTurn(overrides = {}) {
  return {
    schema_version: 'assistant.conversation_turn.v1',
    conversation_id: 'sess_test',
    session_id: 'sess_test',
    request_id: 'req_test',
    id: 'turn_test',
    received_at: '2026-07-09T12:00:00.000Z',
    caller: 'dashboard-customer-support-agent',
    identity_scope: scopedIdentity(),
    user: { email: 'customer@example.com' },
    page_context: {},
    question: 'Question',
    answer: 'Answer',
    intent: 'invoice',
    mode: 'answer',
    needs_handoff: false,
    fallback: false,
    model: {},
    answer_source: '',
    knowledge: [],
    handoff: null,
    ...overrides
  };
}

function interactionFixture() {
  const identity = scopedIdentity();
  return {
    conversation: {
      endpoint: '/v1/assistant/query',
      input: {
        request_id: 'req_interaction_atomic',
        idempotency_key: 'idem_interaction_atomic',
        caller: 'dashboard-customer-support-agent',
        message: 'Atomic interaction',
        conversation: { session_id: 'sess_interaction_atomic' },
        auth_context: identity,
        identity_scope: identity
      },
      answer: {
        request_id: 'req_interaction_atomic',
        reply: 'Atomic interaction answer',
        intent: 'invoice',
        mode: 'answer',
        needs_handoff: false
      }
    },
    event: {
      request_id: 'req_interaction_atomic',
      auth_context: identity,
      identity_scope: identity,
      event: {
        event_type: 'assistant.response.completed',
        session_id: 'sess_interaction_atomic',
        assistant_request_id: 'req_interaction_atomic'
      }
    }
  };
}

function interactionReservationRequest() {
  const fixture = interactionFixture();
  return {
    endpoint: fixture.conversation.endpoint,
    input: fixture.conversation.input
  };
}

function dynamoConversationTurnItem(turn) {
  return {
    sk: { S: `TURN#${turn.received_at}#${turn.id}` },
    turn_json: { S: JSON.stringify(turn) }
  };
}

function createConversationListFakeClient(turns = [], queryInputs = [], updateInputs = []) {
  const markers = new Map();
  const countedTurns = new Set();
  const indexItems = new Map();
  return {
    setIndexedTurnCount(conversationId, count) {
      for (const [key, item] of indexItems) {
        if (item.conversation_id?.S !== conversationId || !item.summary_json?.S) continue;
        const summary = JSON.parse(item.summary_json.S);
        indexItems.set(key, {
          ...item,
          summary_json: { S: JSON.stringify({ ...summary, turn_count: count }) }
        });
      }
    },
    async send(command) {
      if (command instanceof TransactWriteItemsCommand) {
        const countMarker = command.input.TransactItems
          .map(transaction => transaction.Put?.Item)
          .find(item => item?.entity_type?.S === 'conversation_turn_count_marker');
        if (countMarker && countedTurns.has(`${countMarker.pk.S}|${countMarker.sk.S}`)) {
          throw Object.assign(new Error('duplicate turn count marker'), { name: 'TransactionCanceledException' });
        }
        for (const transaction of command.input.TransactItems || []) {
          const item = transaction.Put?.Item;
          if (item?.pk?.S?.startsWith('CONVS#')) {
            turns.push(JSON.parse(item.turn_json.S));
          }
          if (item?.entity_type?.S === 'conversation_list_index') {
            indexItems.set(`${item.pk.S}|${item.sk.S}`, item);
          }
          const deletedItem = transaction.Delete?.Key;
          if (deletedItem) indexItems.delete(`${deletedItem.pk.S}|${deletedItem.sk.S}`);
          if (item?.entity_type?.S === 'conversation_turn_count_marker') {
            countedTurns.add(`${item.pk.S}|${item.sk.S}`);
          }
          const update = transaction.Update;
          if (update?.UpdateExpression.includes('list_index_sort_key = :next')) {
            const key = update.Key.pk.S;
            const marker = markers.get(key) || { ...update.Key };
            marker.list_index_sort_key = update.ExpressionAttributeValues[':next'];
            markers.set(key, marker);
          }
          if (update?.UpdateExpression.includes('ADD turn_count :one')) {
            const updateKey = update.Key.pk.S;
            const marker = markers.get(updateKey) || { ...update.Key };
            marker.entity_type = update.ExpressionAttributeValues[':entity_type'];
            marker.turn_count = { N: String(Number(marker.turn_count?.N || 0) + 1) };
            markers.set(updateKey, marker);
          }
        }
        return {};
      }
      if (command instanceof QueryCommand) {
        queryInputs.push(command.input);
        const pk = command.input.ExpressionAttributeValues[':pk'].S;
        const before = command.input.ExpressionAttributeValues[':before']?.S;
        const after = command.input.ExpressionAttributeValues[':after']?.S;
        const prefix = command.input.ExpressionAttributeValues[':turn']?.S;
        const sortPrefix = command.input.ExpressionAttributeValues[':prefix']?.S;
        if (pk.startsWith('CONVL#')) {
          const available = [...indexItems.values()]
            .filter(item => item.pk.S === pk)
            .filter(item => !sortPrefix || item.sk.S.startsWith(sortPrefix))
            .filter(item => !before || item.sk.S < before)
            .sort((left, right) => command.input.ScanIndexForward === false
              ? right.sk.S.localeCompare(left.sk.S)
              : left.sk.S.localeCompare(right.sk.S));
          const limit = command.input.Limit || available.length;
          const page = available.slice(0, limit);
          return {
            Items: page,
            ...(available.length > page.length
              ? { LastEvaluatedKey: { pk: { S: pk }, sk: page.at(-1)?.sk || { S: '' } } }
              : {})
          };
        }
        let selectedTurns = turns;
        if (pk.startsWith('CONV#')) {
          const conversationId = pk.split('#')[1];
          selectedTurns = turns.filter(turn => turn.conversation_id === conversationId);
        }
        const available = selectedTurns
          .filter(turn => !prefix || `TURN#${turn.received_at}#${turn.id}`.startsWith(prefix))
          .filter(turn => !before || `TURN#${turn.received_at}#${turn.id}` < before)
          .filter(turn => !after || `TURN#${turn.received_at}#${turn.id}` > after)
          .sort((left, right) => (
            command.input.ScanIndexForward === false
              ? `TURN#${right.received_at}#${right.id}`
                .localeCompare(`TURN#${left.received_at}#${left.id}`)
              : `TURN#${left.received_at}#${left.id}`
                .localeCompare(`TURN#${right.received_at}#${right.id}`)
          ));
        const limit = command.input.Limit || available.length;
        const page = available.slice(0, limit).map(dynamoConversationTurnItem);
        return {
          Items: page,
          ...(available.length > page.length
            ? {
                LastEvaluatedKey: {
                  pk: { S: pk },
                  sk: page.at(-1)?.sk || { S: '' }
                }
              }
            : {})
        };
      }
      if (command instanceof GetItemCommand) {
        if (countedTurns.has(`${command.input.Key.pk.S}|${command.input.Key.sk.S}`)) {
          return { Item: { ...command.input.Key, entity_type: { S: 'conversation_turn_count_marker' } } };
        }
        const marker = markers.get(command.input.Key.pk.S);
        return marker ? { Item: marker } : {};
      }
      if (command instanceof UpdateItemCommand) {
        updateInputs.push(command.input);
        const key = command.input.Key.pk.S;
        const values = command.input.ExpressionAttributeValues;
        const existing = markers.get(key) || { ...command.input.Key };
        const expression = command.input.UpdateExpression;
        const sortKey = values[':sort_key']?.S;
        if (expression.includes('first_sort_key = :sort_key')) {
          if ((existing.first_sort_key?.S && sortKey >= existing.first_sort_key.S)
            || (!existing.first_sort_key && existing.latest_sort_key)) return {};
        } else if (expression.includes('latest_sort_key = :sort_key')) {
          if (existing.latest_sort_key?.S && sortKey <= existing.latest_sort_key.S) return {};
        }
        const updated = { ...existing };
        for (const [, attribute, token] of expression.matchAll(/(?:SET\s+|,\s*)([a-z_]+)\s*=\s*:([a-z_]+)/g)) {
          if (values[`:${token}`]) updated[attribute] = values[`:${token}`];
        }
        if (expression.includes('turn_count = if_not_exists')) {
          updated.turn_count = { N: String((Number(existing.turn_count?.N) || 0) + 1) };
        }
        const removeClause = expression.match(/\bREMOVE\s+(.+)$/u)?.[1];
        if (removeClause) {
          for (const attribute of removeClause.split(',').map(value => value.trim())) {
            delete updated[attribute];
          }
        }
        markers.set(key, updated);
        return {};
      }
      assert.fail(`unexpected DynamoDB command: ${command.constructor.name}`);
    }
  };
}

function parseBoolean(value) {
  return /^(1|true|yes)$/i.test(String(value || '').trim());
}

function readTestDynamoDbSettings(env = {}) {
  const endpointValue = String(env.DYNAMODB_TEST_ENDPOINT || '').trim();
  let normalizedEndpoint = '';
  if (endpointValue) {
    let url;
    try {
      url = new URL(endpointValue);
    } catch {
      throw new Error('dynamodb_test_endpoint_must_be_loopback');
    }
    if (
      !['http:', 'https:'].includes(url.protocol)
      || url.username
      || url.password
      || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname.toLowerCase())
    ) {
      throw new Error('dynamodb_test_endpoint_must_be_loopback');
    }
    normalizedEndpoint = url.toString().replace(/\/$/, '');
  }
  return {
    endpoint: normalizedEndpoint,
    region: String(env.DYNAMODB_TEST_REGION || 'us-east-1').trim() || 'us-east-1'
  };
}

function snapshotEnv(keys) {
  return Object.fromEntries(keys.map(key => [key, process.env[key]]));
}

function restoreEnv(snapshot) {
  for (const [key, value] of Object.entries(snapshot)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}
