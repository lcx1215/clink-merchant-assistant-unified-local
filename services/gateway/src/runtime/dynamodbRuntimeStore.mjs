import crypto from 'node:crypto';
import {
  DeleteItemCommand,
  GetItemCommand,
  PutItemCommand,
  QueryCommand,
  ScanCommand,
  TransactWriteItemsCommand,
  UpdateItemCommand
} from '@aws-sdk/client-dynamodb';
import {
  sanitizeContextText,
  sanitizePageContextText
} from '../agent/contextAudit.mjs';
import { normalizeAssistantEvents } from '../agent/eventStore.mjs';
import { compactRunIoSummary } from '../agent/runContext.mjs';
import {
  canReadExactRuntimeScopedRecord,
  canReadRuntimeScopedRecord,
  identityScopeFromInput
} from '../security/identityScope.mjs';
import { attachPortMethods, createPortDescriptor } from './ports.mjs';
import { interactionEndpointDomain } from './interactionIdentity.mjs';
import {
  compareTurns,
  decodeTurnCursor,
  encodeTurnCursor,
  firstNonEmptyString,
  isRouteSafeConversationId,
  safeCorrelationId
} from '../shared/strings.mjs';
import {
  createDynamoDbClient,
  createDynamoDbRuntimeReadiness,
  deleteRuntimeEntityItems,
  dynamoStoreError,
  ensureRuntimeTable,
  isConditionalCheckFailed,
  normalizeDynamoDbConfig,
  scanAll
} from './dynamodbClient.mjs';

const SENSITIVE_KEY_RE = /(secret|token|password|cookie|authorization|api[_-]?key|signing|credential|otp|private[_-]?key)/i;
const INTERACTION_RESERVATION_LEASE_SECONDS = 300;
const MAX_EVENT_LIST_SCAN_ITEMS = 10_000;
const MAX_CONVERSATION_LIST_SCAN_TURNS = 10_000;
const MAX_CONVERSATION_SUMMARY_SCAN_TURNS = 10_000;
const MAX_CONVERSATION_REQUEST_READ_UNITS = 10_000;
const CONVERSATION_LIST_INDEX_MIGRATION_BATCH_SIZE = 25;

export function createDynamoDbRuntimeStorePorts(config = {}) {
  const state = createRuntimeState(config);
  return {
    runs: createDynamoDbRunStorePort(state),
    events: createDynamoDbEventStorePort(state),
    conversations: createDynamoDbConversationStorePort(state),
    interactions: createDynamoDbInteractionStorePort(state)
  };
}

export function createDynamoDbRunStorePort(stateOrConfig = {}) {
  const state = stateOrConfig.getClient ? stateOrConfig : createRuntimeState(stateOrConfig);
  return attachPortMethods(
    createPortDescriptor({
      kind: 'run_store',
      name: 'dynamodb-run-store',
      version: 'runtime.dynamodb.runs.v1',
      status: storeStatus(state.config),
      capabilities: [
        'idempotency',
        'shared-idempotency',
        'dynamodb-persistence',
        'multi-replica',
        'async-execution',
        'identity-scope-fail-closed'
      ],
      metadata: {
        source: 'dynamodb',
        table: state.config.runtimeTable,
        endpoint_configured: Boolean(state.config.endpoint),
        region: state.config.region
      }
    }),
    {
      async configure(options = {}) {
        state.merge(options);
        const client = state.getClient();
        await state.ensure();
        if (options.reset === true) {
          await deleteRuntimeEntityItems({ client, tableName: state.config.runtimeTable, entityType: 'run' });
          await deleteRuntimeEntityItems({ client, tableName: state.config.runtimeTable, entityType: 'run_idempotency' });
        }
        return {
          source: 'dynamodb-run-store',
          table: state.config.runtimeTable,
          endpoint_configured: Boolean(state.config.endpoint),
          region: state.config.region,
          runs: await countRuntimeItems({ client, tableName: state.config.runtimeTable, entityType: 'run' })
        };
      },
      async ready() {
        return typeof state.ready === 'function'
          ? state.ready()
          : state.ensure();
      },
      async create(input) {
        await state.ensure();
        return createDynamoDbRun({ state, input });
      },
      async get(id, options = {}) {
        await state.ensure();
        const run = await getDynamoDbRun({ state, id });
        const authContext = options.auth_context || options.authContext || {};
        return run && canReadExactRuntimeScopedRecord(run.identity_scope, authContext)
          ? run
          : null;
      },
      async execute(run, orchestrator) {
        await state.ensure();
        return executeDynamoDbRun({ state, run, orchestrator });
      },
      async fail(run, error) {
        await state.ensure();
        return updateDynamoDbRun({
          state,
          id: run.id,
          patch: {
            status: 'failed',
            error: {
              message: error?.message || 'assistant_run_execute_failed'
            }
          }
        });
      }
    }
  );
}

export function createDynamoDbEventStorePort(stateOrConfig = {}) {
  const state = stateOrConfig.getClient ? stateOrConfig : createRuntimeState(stateOrConfig);
  return attachPortMethods(
    createPortDescriptor({
      kind: 'event_store',
      name: 'dynamodb-event-store',
      version: 'runtime.dynamodb.events.v1',
      status: storeStatus(state.config),
      capabilities: ['append', 'list', 'redaction', 'dynamodb-persistence', 'identity-scope-fail-closed'],
      metadata: {
        source: 'dynamodb',
        table: state.config.runtimeTable,
        endpoint_configured: Boolean(state.config.endpoint),
        region: state.config.region
      }
    }),
    {
      async record(input = {}) {
        await state.ensure();
        const normalized = normalizeAssistantEvents(input);
        await Promise.all(normalized.events.map(event => putRuntimeItems({
          state,
          items: [
            eventItem(event, state.config.retentionDays),
            eventScopeIndexItem(event, state.config.retentionDays)
          ].filter(Boolean)
        })));
        return {
          ...normalized,
          source: 'dynamodb-event-store'
        };
      },
      async list(input = {}) {
        await state.ensure();
        return listDynamoDbEvents({ state, input });
      },
      async clear() {
        await state.ensure();
        await deleteRuntimeEntityItems({
          client: state.getClient(),
          tableName: state.config.runtimeTable,
          entityType: 'event'
        });
        await deleteRuntimeEntityItems({
          client: state.getClient(),
          tableName: state.config.runtimeTable,
          entityType: 'event_scope_index'
        });
      }
    }
  );
}

export function createDynamoDbConversationStorePort(stateOrConfig = {}) {
  const state = stateOrConfig.getClient ? stateOrConfig : createRuntimeState(stateOrConfig);
  return attachPortMethods(
    createPortDescriptor({
      kind: 'conversation_store',
      name: 'dynamodb-conversation-store',
      version: 'runtime.dynamodb.conversations.v1',
      status: storeStatus(state.config),
      capabilities: [
        'turn-capture',
        'search',
        'analytics',
        'redaction',
        'dynamodb-persistence',
        'identity-scope-fail-closed'
      ],
      metadata: {
        source: 'dynamodb',
        table: state.config.runtimeTable,
        endpoint_configured: Boolean(state.config.endpoint),
        region: state.config.region
      }
    }),
    {
      async recordTurn(input = {}) {
        await state.ensure();
        const turn = normalizeConversationTurn(input);
        await putRuntimeItems({
          state,
          items: [
            ...conversationItems(turn, state.config.retentionDays),
            conversationScopeIndexItem(turn, state.config.retentionDays)
          ].filter(Boolean)
        });
        await updateConversationListMarker({ state, turn });
        return {
          ok: true,
          source: 'dynamodb-conversation-store',
          turn: conversationTurnSummary(turn)
        };
      },
      async list(input = {}) {
        await state.ensure();
        return listDynamoDbConversations({ state, input });
      },
      async get(input = {}) {
        await state.ensure();
        return getDynamoDbConversation({
          state,
          input,
          maxScannedTurns: MAX_CONVERSATION_SUMMARY_SCAN_TURNS,
          readBudget: createDynamoReadBudget(MAX_CONVERSATION_REQUEST_READ_UNITS)
        });
      },
      async insights(input = {}) {
        await state.ensure();
        return summarizeDynamoDbConversations({
          state,
          input,
          maxScannedTurns: MAX_CONVERSATION_SUMMARY_SCAN_TURNS,
          readBudget: createDynamoReadBudget(MAX_CONVERSATION_REQUEST_READ_UNITS)
        });
      }
    }
  );
}

export function createDynamoDbInteractionStorePort(stateOrConfig = {}) {
  const state = stateOrConfig.getClient ? stateOrConfig : createRuntimeState(stateOrConfig);
  return attachPortMethods(
    createPortDescriptor({
      kind: 'interaction_store',
      name: 'dynamodb-interaction-store',
      version: 'runtime.dynamodb.interactions.v1',
      status: storeStatus(state.config),
      capabilities: [
        'conversation-event-transaction',
        'atomic-request-reservation',
        'completed-request-replay',
        'in-progress-request-detection',
        'dynamodb-persistence',
        'identity-scope-fail-closed'
      ],
      metadata: {
        source: 'dynamodb',
        table: state.config.runtimeTable,
        endpoint_configured: Boolean(state.config.endpoint),
        region: state.config.region
      }
    }),
    {
      async reserve(input = {}) {
        await state.ensure();
        const interactionKey = interactionReceiptKey({
          endpoint: input.endpoint,
          input: input.input
        });
        if (!interactionKey) {
          return { ok: true, skipped: true, reason: 'request_key_missing' };
        }
        const token = crypto.randomUUID();
        const now = Math.floor(Date.now() / 1000);
        const requestHash = interactionRequestHash({
          endpoint: input.endpoint,
          input: input.input
        });
        const legacyKey = legacyInteractionReceiptKey({
          endpoint: input.endpoint,
          input: input.input
        });
        if (legacyKey && legacyKey !== interactionKey) {
          const legacyReceipt = await readInteractionReceipt({
            state,
            interactionKey: legacyKey
          });
          if (legacyReceipt && textAttr(legacyReceipt.request_hash) === requestHash) {
            const expiredLegacyReservation = textAttr(legacyReceipt.status) === 'processing'
              && Number(legacyReceipt.lease_expires_at?.N) < Math.floor(Date.now() / 1000);
            if (!expiredLegacyReservation) {
              return interactionReservationFromReceipt({
                state,
                existing: legacyReceipt,
                requestHash,
                endpoint: input.endpoint,
                requestInput: input.input
              });
            }
          }
        }
        try {
          await state.getClient().send(new PutItemCommand({
            TableName: state.config.runtimeTable,
            Item: interactionReservationItem({
              interactionKey,
              token,
              requestHash,
              requestId: interactionRequestId(input.input),
              reservedAt: new Date(now * 1000).toISOString(),
              leaseExpiresAt: now + INTERACTION_RESERVATION_LEASE_SECONDS,
              retentionDays: state.config.retentionDays
            }),
            ConditionExpression: 'attribute_not_exists(pk) OR (#status = :processing AND lease_expires_at < :now)',
            ExpressionAttributeNames: {
              '#status': 'status'
            },
            ExpressionAttributeValues: {
              ':processing': s('processing'),
              ':now': n(now)
            }
          }));
        } catch (error) {
          if (!isConditionalCheckFailed(error)) throw error;
          const existing = await readInteractionReceipt({
            state,
            interactionKey
          });
          if (!existing || textAttr(existing.request_hash) !== requestHash) {
            throw dynamoStoreError('dynamodb_interaction_duplicate', 409);
          }
          return interactionReservationFromReceipt({
            state,
            existing,
            requestHash,
            endpoint: input.endpoint,
            requestInput: input.input
          });
        }
        return {
          ok: true,
          reserved: true,
          interactionKey,
          token,
          requestHash
        };
      },
      async record(input = {}) {
        await state.ensure();
        const conversation = input.conversation || {};
        const turn = normalizeConversationTurn(conversation);
        const normalizedEvents = normalizeAssistantEvents(input.event || {});
        const interactionKey = interactionReceiptKey(conversation, turn);
        const reservation = normalizeInteractionReservation(input.reservation);
        if (interactionKey && (
          !reservation
          || reservation.interactionKey !== interactionKey
        )) {
          throw dynamoStoreError('dynamodb_interaction_reservation_required');
        }
        const transactItems = [
          interactionReceiptFinalization({
            tableName: state.config.runtimeTable,
            reservation,
            requestId: turn.request_id,
            turnId: turn.id,
            receivedAt: turn.received_at,
            terminalStatus: interactionTerminalStatus(conversation),
            publicResponse: conversation.public_response,
            httpStatus: conversation.http_status,
            retentionDays: state.config.retentionDays
          }),
          ...conversationItems(turn, state.config.retentionDays),
          conversationScopeIndexItem(turn, state.config.retentionDays),
          ...normalizedEvents.events.flatMap(event => [
            eventItem(event, state.config.retentionDays),
            eventScopeIndexItem(event, state.config.retentionDays)
          ])
        ].filter(Boolean).map(item => (
          item.Update
            ? item
            : {
                Put: {
                  TableName: state.config.runtimeTable,
                  Item: item
                }
              }
        ));

        try {
          await state.getClient().send(new TransactWriteItemsCommand({
            TransactItems: transactItems
          }));
        } catch (error) {
          if (!isInteractionReplay(error)) throw error;
          throw dynamoStoreError('dynamodb_interaction_duplicate', 409);
        }
        let listIndexRepairPending = false;
        try {
          await updateConversationListMarker({ state, turn });
        } catch {
          // The interaction transaction is already durable. Exact-scope list
          // reads advance from the committed turn index and repair this marker.
          listIndexRepairPending = true;
        }

        return {
          ok: true,
          reused: false,
          source: 'dynamodb-interaction-store',
          list_index_repair_pending: listIndexRepairPending,
          request_id: turn.request_id,
          turn: conversationTurnSummary(turn),
          accepted_events: normalizedEvents.accepted
        };
      },
      async release(input = {}) {
        await state.ensure();
        const reservation = normalizeInteractionReservation(input.reservation || input);
        if (!reservation) {
          return { ok: true, skipped: true, reason: 'reservation_missing' };
        }
        try {
          await state.getClient().send(new DeleteItemCommand({
            TableName: state.config.runtimeTable,
            Key: interactionReceiptKeyAttributes(reservation.interactionKey),
            ConditionExpression: 'reservation_token = :reservation_token AND #status = :processing',
            ExpressionAttributeNames: {
              '#status': 'status'
            },
            ExpressionAttributeValues: {
              ':reservation_token': s(reservation.token),
              ':processing': s('processing')
            }
          }));
        } catch (error) {
          if (!isConditionalCheckFailed(error)) throw error;
          return { ok: true, skipped: true, reason: 'reservation_not_owned' };
        }
        return { ok: true, released: true };
      }
    }
  );
}

export function normalizeDynamoDbRuntimeStoreConfig(config = {}) {
  return normalizeDynamoDbConfig(config.dynamoDb || config.runStore?.dynamoDb || config, {});
}

function createRuntimeState(config = {}) {
  let current = normalizeDynamoDbRuntimeStoreConfig(config);
  let client = null;
  let tablePromise = null;
  let operationReadyPromise = null;
  let runtimeReadiness = null;

  const getClient = () => {
    if (!current.runtimeTable) throw dynamoStoreError('dynamodb_runtime_table_not_configured');
    if (!client) client = createDynamoDbClient(current);
    return client;
  };

  const ensureTable = () => {
    if (!tablePromise) {
      tablePromise = ensureRuntimeTable({
        allowCreate: current.local
          && current.accessKeyId === 'local'
          && current.secretAccessKey === 'local',
        client: getClient(),
        tableName: current.runtimeTable
      }).catch((error) => {
        tablePromise = null;
        throw error;
      });
    }
    return tablePromise;
  };

  const getRuntimeReadiness = () => {
    if (!runtimeReadiness) {
      runtimeReadiness = createDynamoDbRuntimeReadiness({
        client: getClient(),
        tableName: current.runtimeTable,
        ttlAttribute: current.retentionDays ? 'expires_at' : ''
      });
    }
    return runtimeReadiness;
  };

  return {
    get config() {
      return current;
    },
    merge(options = {}) {
      current = normalizeDynamoDbRuntimeStoreConfig({
        dynamoDb: {
          ...current,
          ...(options.dynamoDb || {}),
          ...pickDynamoDbOptions(options)
        }
      });
      client = null;
      tablePromise = null;
      operationReadyPromise = null;
      runtimeReadiness = null;
    },
    getClient() {
      return getClient();
    },
    ready() {
      return ensureTable().then(() => getRuntimeReadiness()());
    },
    ensure() {
      if (!operationReadyPromise) {
        operationReadyPromise = this.ready().catch((error) => {
          operationReadyPromise = null;
          throw error;
        });
      }
      return operationReadyPromise;
    }
  };
}

function pickDynamoDbOptions(options = {}) {
  return withoutEmpty({
    endpoint: options.endpoint || options.dynamodbEndpoint || options.dynamoDbEndpoint,
    region: options.region || options.awsRegion,
    runtimeTable: options.runtimeTable || options.dynamodbRuntimeTable || options.tableName,
    accessKeyId: options.accessKeyId,
    secretAccessKey: options.secretAccessKey,
    sessionToken: options.sessionToken
  });
}

function withoutEmpty(value = {}) {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined && item !== null && item !== '')
  );
}

function storeStatus(config = {}) {
  return config.runtimeTable ? 'ready' : 'missing_table';
}

async function createDynamoDbRun({ state, input }) {
  const idempotencyKey = input.idempotency_key || input.idempotencyKey || '';
  const idempotencyIndexKey = scopedIdempotencyKey(input, idempotencyKey);
  const legacyIdempotencyIndexKey = legacyScopedIdempotencyKey(input, idempotencyKey);

  for (const lookupKey of [...new Set([legacyIdempotencyIndexKey, idempotencyIndexKey].filter(Boolean))]) {
    const existing = await getRunByIdempotencyKey({ state, idempotencyIndexKey: lookupKey });
    if (isSameRunIdempotencyIdentity(existing, input)) return { run: existing, reused: true };
  }

  const now = new Date().toISOString();
  const safeInput = sanitizeRuntimeValue(input, 6);
  const identityScope = identityScopeFromInput(input);
  const run = {
    id: `run_${crypto.randomUUID()}`,
    schema_version: 'assistant.run.v1',
    status: 'queued',
    created_at: now,
          updated_at: now,
          idempotency_key: idempotencyKey || null,
          identity_scope: identityScope,
          caller: safeInput.caller || null,
    experiment: safeInput.experiment || null,
    input: safeInput,
    result: null,
    error: null
  };

  try {
    if (idempotencyIndexKey) {
      await state.getClient().send(new TransactWriteItemsCommand({
        TransactItems: [
          {
            Put: {
              TableName: state.config.runtimeTable,
              Item: runItem(run, idempotencyIndexKey, state.config.retentionDays),
              ConditionExpression: 'attribute_not_exists(pk)'
            }
          },
          {
            Put: {
              TableName: state.config.runtimeTable,
              Item: idempotencyItem({
                idempotencyIndexKey,
                runId: run.id,
                createdAt: run.created_at,
                retentionDays: state.config.retentionDays
              }),
              ConditionExpression: 'attribute_not_exists(pk)'
            }
          }
        ]
      }));
    } else {
      await putRuntimeItem({ state, item: runItem(run, '', state.config.retentionDays) });
    }
    return { run, reused: false };
  } catch (error) {
    if (!idempotencyIndexKey || !isConditionalCheckFailed(error)) throw error;
    const existing = await getRunByIdempotencyKey({ state, idempotencyIndexKey });
    if (!isSameRunIdempotencyIdentity(existing, input)) throw error;
    return { run: existing, reused: true };
  }
}

function isSameRunIdempotencyIdentity(run, input = {}) {
  if (!run) return false;
  const existingScope = identityScopeFromInput({ identity_scope: run.identity_scope });
  const requestedScope = identityScopeFromInput(input);
  const requestedIdempotencyKey = sanitizeRuntimeString(
    input.idempotency_key || input.idempotencyKey || '',
    300
  );
  return existingScope.scoped === requestedScope.scoped
    && existingScope.tenant_id === requestedScope.tenant_id
    && existingScope.account_id === requestedScope.account_id
    && existingScope.user_id === requestedScope.user_id
    && sanitizeRuntimeString(run.caller || '', 120)
      === sanitizeRuntimeString(input.caller || '', 120)
    && sanitizeRuntimeString(run.idempotency_key || '', 300) === requestedIdempotencyKey;
}

async function executeDynamoDbRun({ state, run, orchestrator }) {
  const claim = await claimQueuedDynamoDbRun({ state, run });
  if (!claim.claimed) return claim.run;
  const claimedRun = claim.run;
  try {
    const executionInput = {
      ...claimedRun.input,
      request_id: safeCorrelationId(claimedRun.input?.request_id || claimedRun.id),
      auth_context: claimedRun.identity_scope,
      identity_scope: claimedRun.identity_scope
    };
    const result = await orchestrator.askAssistant(executionInput);
    return updateDynamoDbRun({
      state,
      id: claimedRun.id,
      patch: {
        status: 'succeeded',
        result,
        error: null
      }
    });
  } catch (error) {
    return updateDynamoDbRun({
      state,
      id: claimedRun.id,
      patch: {
        status: 'failed',
        error: {
          message: error.message
        }
      }
    });
  }
}

async function claimQueuedDynamoDbRun({ state, run }) {
  const updated = {
    ...run,
    status: 'running',
    updated_at: new Date().toISOString()
  };
  try {
    await state.getClient().send(new PutItemCommand({
      TableName: state.config.runtimeTable,
      Item: runItem(
        updated,
        scopedIdempotencyKey(updated.input || {}, updated.idempotency_key),
        state.config.retentionDays
      ),
      ConditionExpression: '#status = :queued',
      ExpressionAttributeNames: { '#status': 'status' },
      ExpressionAttributeValues: { ':queued': s('queued') }
    }));
    return { claimed: true, run: updated };
  } catch (error) {
    if (!isConditionalCheckFailed(error)) throw error;
    return {
      claimed: false,
      run: await getDynamoDbRun({ state, id: run.id })
    };
  }
}

async function updateDynamoDbRun({ state, id, patch }) {
  const existing = await getDynamoDbRun({ state, id });
  if (!existing) return null;
  const updated = {
    ...existing,
    ...sanitizeRunPatch(patch),
    updated_at: new Date().toISOString()
  };
  await putRuntimeItem({
    state,
    item: runItem(
      updated,
      scopedIdempotencyKey(updated.input || {}, updated.idempotency_key),
      state.config.retentionDays
    )
  });
  return updated;
}

async function getDynamoDbRun({ state, id }) {
  const result = await state.getClient().send(new GetItemCommand({
    TableName: state.config.runtimeTable,
    Key: {
      pk: s(`RUN#${String(id || '')}`),
      sk: s('RUN')
    }
  }));
  return parseJsonAttr(result.Item?.run_json);
}

async function getRunByIdempotencyKey({ state, idempotencyIndexKey }) {
  const result = await state.getClient().send(new GetItemCommand({
    TableName: state.config.runtimeTable,
    Key: {
      pk: s(`IDEMPOTENCY#${idempotencyIndexKey}`),
      sk: s('RUN')
    }
  }));
  const runId = textAttr(result.Item?.run_id);
  return runId ? getDynamoDbRun({ state, id: runId }) : null;
}

async function listDynamoDbEvents({ state, input = {} }) {
  const requestId = sanitizeRuntimeString(input.request_id || input.requestId || crypto.randomUUID(), 120);
  const limit = clampNumber(input.limit, 1, 100, 50);
  const sessionId = sanitizeRuntimeString(input.session_id || input.sessionId || '', 120);
  const eventType = sanitizeRuntimeString(input.event_type || input.eventType || '', 120);
  const authContext = input.auth_context || input.authContext || {};
  const rows = await queryScopedRuntimeJson({
    state,
    indexPrefix: 'EVENTS',
    authContext,
    jsonField: 'event_json',
    maxResults: MAX_EVENT_LIST_SCAN_ITEMS,
    readBudget: createDynamoReadBudget(MAX_CONVERSATION_REQUEST_READ_UNITS)
  });
  const filtered = rows
    .filter(event => {
      if (sessionId && event.session_id !== sessionId) return false;
      if (eventType && event.event_type !== eventType) return false;
      return canReadRuntimeScopedRecord(event.identity_scope, authContext);
    })
    .sort((a, b) => String(b.received_at || '').localeCompare(String(a.received_at || '')));
  const data = filtered.slice(0, limit);

  return {
    schema_version: 'assistant.events.list.v1',
    request_id: requestId,
    events: data,
    pagination: {
      limit,
      returned: data.length,
      total_available: filtered.length
    },
    filters: {
      session_id: sessionId || null,
      event_type: eventType || null
    },
    source: 'dynamodb-event-store'
  };
}

async function listDynamoDbConversations({ state, input = {} }) {
  const requestId = sanitizeRuntimeString(input.request_id || input.requestId || crypto.randomUUID(), 120);
  const limit = clampNumber(input.limit, 1, 100, 50);
  const cursor = decodeConversationCursor(
    input.cursor || input.next_cursor || input.nextCursor || ''
  );
  const query = sanitizeRuntimeString(input.q || input.query || '', 240).toLowerCase();
  const intent = sanitizeRuntimeString(input.intent || '', 120);
  const fallback = parseOptionalBoolean(input.fallback);
  const needsTurnsForFilter = Boolean(query || intent || fallback !== null);
  const authContext = input.auth_context || input.authContext || {};
  const exactIdentityScope = input.exact_identity_scope === true
    || input.exactIdentityScope === true;
  const canReadTurn = exactIdentityScope
    ? canReadExactRuntimeScopedRecord
    : canReadRuntimeScopedRecord;
  const scopeKeys = scopeIndexKeysForRequester(authContext, {
    exact: exactIdentityScope
  });
  const matching = [];
  const readBudget = createDynamoReadBudget(MAX_CONVERSATION_REQUEST_READ_UNITS);
  if (!needsTurnsForFilter && exactIdentityScope && scopeKeys.length === 1) {
    const exactScopeKey = exactScopeIndexKey(authContext);
    let migrationComplete = false;
    while (!migrationComplete && readBudget.remaining >= 128) {
      migrationComplete = await advanceExactConversationListIndexMigration({
        state,
        legacyScopeKey: scopeKeys[0],
        exactScopeKey,
        identityScope: authContext,
        readBudget
      });
    }
    if (!migrationComplete) {
      throw dynamoStoreError('conversation_list_index_migration_in_progress', 503);
    }
    return listDynamoDbConversationsFromIndex({
      state,
      requestId,
      limit,
      cursor,
      authContext,
      exactIdentityScope,
      scopeKeys: [exactScopeKey],
      readBudget
    });
  }
  // Exact, unfiltered reads use their own collision-safe summary partition above.
  if (!needsTurnsForFilter && !exactIdentityScope) {
    const indexesReady = await Promise.all(scopeKeys.map(scopeKey => (
      advanceConversationListIndexMigration({ state, scopeKey, readBudget })
    )));
    if (indexesReady.every(Boolean)) {
      return listDynamoDbConversationsFromIndex({
        state,
        requestId,
        limit,
        cursor,
        authContext,
        exactIdentityScope,
        scopeKeys,
        readBudget
      });
    }
  }
  const seenConversationIds = new Set();
  let beforeSortKey = cursor?.sort_key || null;
  let scannedTurns = 0;
  let exhausted = scopeKeys.length === 0;

  while (!exhausted && matching.length <= limit) {
    const pages = [];
    for (let index = 0; index < scopeKeys.length; index += 1) {
      const partitionsLeft = scopeKeys.length - index;
      const perPartitionUnits = Math.floor(readBudget.remaining / partitionsLeft);
      const queryLimit = Math.min(limit + 1, Math.max(1, perPartitionUnits - 1));
      pages.push(await queryConversationTurnPage({
        state,
        scopeKey: scopeKeys[index],
        beforeSortKey,
        limit: queryLimit,
        readBudget
      }));
    }
    const candidates = pages.flatMap(page => page.items).sort((left, right) => (
      right.sort_key.localeCompare(left.sort_key)
    ));
    if (candidates.length === 0) {
      exhausted = true;
      break;
    }

    for (const candidate of candidates) {
      if (scannedTurns >= MAX_CONVERSATION_LIST_SCAN_TURNS) {
        throw dynamoStoreError('conversation_history_query_too_large', 503);
      }
      scannedTurns += 1;
      beforeSortKey = candidate.sort_key;
      const conversationId = sanitizeRuntimeString(
        candidate.turn.conversation_id || '',
        180
      );
      if (!conversationId || seenConversationIds.has(conversationId)) continue;
      if (!canReadTurn(candidate.turn.identity_scope, authContext)) continue;
      seenConversationIds.add(conversationId);

      const marker = exactIdentityScope
        ? null
        : await readConversationListMarker({
            state,
            scopeKey: candidate.scope_key,
            conversationId,
            readBudget
          });
      if (cursor && marker?.latest_sort_key && marker.latest_sort_key >= cursor.sort_key) continue;

      let turns = [];
      let summary = !needsTurnsForFilter && !exactIdentityScope
        ? conversationListSummaryFromMarker(marker, conversationId)
        : null;
      if (!summary) {
        const detail = await getDynamoDbConversation({
          state,
          input: {
            conversation_id: conversationId,
            auth_context: authContext,
            exact_identity_scope: exactIdentityScope,
            allow_unbounded: true
          },
          maxScannedTurns: MAX_CONVERSATION_SUMMARY_SCAN_TURNS,
          readBudget
        });
        turns = detail.turns || [];
        if (!turns.length) continue;
        const detailSummary = conversationHistorySummary(turns);
        summary = {
          ...detailSummary,
          list_sort_key: conversationListIndexSortKey(
            `TURN#${detailSummary.updated_at}#${detailSummary.id}`,
            conversationId
          )
        };
      }
      const latestSortKey = `TURN#${summary.updated_at}#${summary.id}`;
      if (cursor && latestSortKey >= cursor.sort_key) {
        if (turns.length && !exactIdentityScope) {
          await updateConversationListMarkers({ state, turns, readBudget });
        }
        continue;
      }
      if (turns.length && !exactIdentityScope) {
        await updateConversationListMarkers({ state, turns, readBudget });
      }
      if (intent && !turns.some(turn => turn.intent === intent)) continue;
      if (
        fallback !== null
        && !turns.some(turn => Boolean(turn.fallback) === fallback)
      ) {
        continue;
      }
      if (query && !turns.some(turn => [
        turn.question,
        turn.answer,
        turn.intent,
        turn.page_context?.title,
        turn.page_context?.product_area,
        turn.page_context?.visible_section
      ].filter(Boolean).join(' ').toLowerCase().includes(query))) {
        continue;
      }
      matching.push(summary);
      if (matching.length > limit) break;
    }
    if (matching.length > limit) break;
    exhausted = pages.every(page => !page.has_more);
  }

  const page = matching.slice(0, limit).sort(compareConversationHistory);
  const hasMore = matching.length > limit;
  const nextCursor = hasMore && page.length > 0
    ? encodeConversationCursor(page.at(-1))
    : null;

  return {
    schema_version: 'assistant.conversations.list.v2',
    request_id: requestId,
    conversations: page,
    pagination: {
      limit,
      returned: page.length,
      total_available: null,
      has_more: hasMore,
      next_cursor: nextCursor
    },
    filters: {
      q: query || null,
      intent: intent || null,
      fallback
    },
    source: 'dynamodb-conversation-store'
  };
}

async function listDynamoDbConversationsFromIndex({
  state,
  requestId,
  limit,
  cursor,
  authContext,
  exactIdentityScope,
  scopeKeys,
  readBudget
}) {
  const pageResults = await Promise.all(scopeKeys.map(scopeKey => (
    queryConversationSummaryIndexPage({
      state,
      scopeKey,
      cursor,
      limit,
      readBudget
    })
  )));
  const seen = new Set();
  const conversations = pageResults
    .flatMap(result => result.conversations)
    .sort(compareConversationHistory)
    .filter(conversation => {
      const id = sanitizeRuntimeString(conversation.conversation_id || '', 180);
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  const page = [];
  let budgetLimited = false;
  let lastExaminedConversation = null;
  let examinedCount = 0;
  for (const conversation of conversations) {
    if (page.length >= limit) break;
    let detail;
    try {
      detail = await getDynamoDbConversation({
        state,
        input: {
          conversation_id: conversation.conversation_id,
          request_id: requestId,
          auth_context: authContext,
          exact_identity_scope: exactIdentityScope
        },
        maxScannedTurns: MAX_CONVERSATION_SUMMARY_SCAN_TURNS,
        readBudget
      });
    } catch (error) {
      if (
        error?.code !== 'conversation_history_query_too_large'
        || page.length === 0
      ) {
        throw error;
      }
      budgetLimited = true;
      break;
    }
    lastExaminedConversation = conversation;
    examinedCount += 1;
    if (!detail?.turns?.length) continue;
    const authorizedSummary = conversationHistorySummary(detail.turns);
    page.push({
      ...conversation,
      ...authorizedSummary,
      list_sort_key: conversationListIndexSortKey(
        `TURN#${authorizedSummary.updated_at}#${authorizedSummary.id}`,
        authorizedSummary.conversation_id
      )
    });
  }
  const hasMore = budgetLimited
    || examinedCount < conversations.length
    || pageResults.some(result => result.hasMore);
  const nextCursor = hasMore && lastExaminedConversation
    ? encodeConversationCursor(lastExaminedConversation)
    : null;

  return {
    schema_version: 'assistant.conversations.list.v2',
    request_id: requestId,
    conversations: page,
    pagination: {
      limit,
      returned: page.length,
      total_available: null,
      has_more: hasMore,
      next_cursor: nextCursor
    },
    filters: {
      q: null,
      intent: null,
      fallback: null
    },
    source: 'dynamodb-conversation-store'
  };
}

async function queryConversationSummaryIndexPage({
  state,
  scopeKey,
  cursor,
  limit,
  readBudget
}) {
  const beforeSortKey = cursor?.list_sort_key
    || (cursor ? `CONV#${cursor.sort_key}#` : null);
  const queryLimit = limit + 1;
  const command = new QueryCommand({
    TableName: state.config.runtimeTable,
    KeyConditionExpression: beforeSortKey
      ? 'pk = :pk AND sk < :before'
      : 'pk = :pk AND begins_with(sk, :prefix)',
    ExpressionAttributeValues: beforeSortKey
      ? { ':pk': s(`CONVL#${scopeKey}`), ':before': s(beforeSortKey) }
      : { ':pk': s(`CONVL#${scopeKey}`), ':prefix': s('CONV#') },
    Limit: queryLimit,
    ScanIndexForward: false
  });
  const result = await sendBudgetedQuery({
    state,
    command,
    readBudget,
    limit: queryLimit
  });
  return {
    conversations: (result.Items || [])
      .map(item => {
        const summary = parseJsonAttr(item.summary_json);
        const conversationId = sanitizeRuntimeString(item.conversation_id?.S || '', 180);
        const sortKey = textAttr(item.sk);
        return summary && conversationId && sortKey
          ? { ...summary, conversation_id: conversationId, list_sort_key: sortKey }
          : null;
      })
      .filter(conversation => conversation && (!cursor
        || compareConversationHistory(conversation, cursor) > 0)),
    hasMore: Boolean(result.LastEvaluatedKey)
  };
}

async function advanceConversationListIndexMigration({ state, scopeKey, readBudget }) {
  const key = conversationListIndexMigrationKey(scopeKey);
  const marker = await sendBudgetedGet({
    state,
    readBudget,
    command: new GetItemCommand({
      TableName: state.config.runtimeTable,
      Key: key,
      ConsistentRead: true
    })
  });
  if (marker.Item?.migration_complete?.S === 'true') return true;
  const previousSortKey = textAttr(marker.Item?.last_sort_key);
  const page = await sendBudgetedQuery({
    state,
    readBudget,
    limit: CONVERSATION_LIST_INDEX_MIGRATION_BATCH_SIZE,
    command: new QueryCommand({
      TableName: state.config.runtimeTable,
      KeyConditionExpression: previousSortKey
        ? 'pk = :pk AND sk > :after'
        : 'pk = :pk AND begins_with(sk, :turn)',
      ExpressionAttributeValues: previousSortKey
        ? { ':pk': s(`CONVS#${scopeKey}`), ':after': s(previousSortKey) }
        : { ':pk': s(`CONVS#${scopeKey}`), ':turn': s('TURN#') },
      Limit: CONVERSATION_LIST_INDEX_MIGRATION_BATCH_SIZE,
      ScanIndexForward: true
    })
  });
  const items = page.Items || [];
  const turns = items.map(item => parseJsonAttr(item.turn_json)).filter(Boolean);
  const conversationIds = new Set();
  for (const turn of turns) {
    const conversationId = sanitizeRuntimeString(turn.conversation_id || '', 180);
    if (!conversationId || scopeIndexKey(turn.identity_scope) !== scopeKey) continue;
    await updateConversationListMarker({
      state,
      turn,
      scopeKey,
      conversationId,
      readBudget,
      refreshIndex: false
    });
    conversationIds.add(conversationId);
  }
  for (const conversationId of conversationIds) {
    await refreshConversationListIndex({ state, scopeKey, conversationId, readBudget });
  }

  const lastSortKey = textAttr(items.at(-1)?.sk);
  const complete = !page.LastEvaluatedKey;
  const expiresAt = ttlAttribute(Date.now() / 1_000, state.config.retentionDays).expires_at;
  const expressionAttributeValues = {
    ':entity_type': s('conversation_list_index_migration'),
    ':complete': s(complete ? 'true' : 'false'),
    ':incomplete': s('false'),
    ...(expiresAt ? { ':expires_at': expiresAt } : {}),
    ...(previousSortKey ? { ':previous': s(previousSortKey) } : {}),
    ...(lastSortKey ? { ':last': s(lastSortKey) } : {})
  };
  const updateExpression = `SET entity_type = :entity_type, migration_complete = :complete${lastSortKey
    ? ', last_sort_key = :last'
    : ''}${expiresAt ? ', expires_at = :expires_at' : ''}`;
  const conditionExpression = previousSortKey
    ? 'last_sort_key = :previous AND migration_complete = :incomplete'
    : 'attribute_not_exists(last_sort_key) AND attribute_not_exists(migration_complete)';
  try {
    await state.getClient().send(new UpdateItemCommand({
      TableName: state.config.runtimeTable,
      Key: key,
      UpdateExpression: updateExpression,
      ConditionExpression: conditionExpression,
      ExpressionAttributeValues: expressionAttributeValues
    }));
    return complete;
  } catch (error) {
    if (!isConditionalCheckFailed(error)) throw error;
    const latest = await sendBudgetedGet({
      state,
      readBudget,
      command: new GetItemCommand({
        TableName: state.config.runtimeTable,
        Key: key,
        ConsistentRead: true
      })
    });
    return latest.Item?.migration_complete?.S === 'true';
  }
}

async function advanceExactConversationListIndexMigration({
  state,
  legacyScopeKey,
  exactScopeKey,
  identityScope,
  readBudget
}) {
  const key = conversationListIndexMigrationKey(exactScopeKey);
  const marker = await sendBudgetedGet({
    state,
    readBudget,
    command: new GetItemCommand({
      TableName: state.config.runtimeTable,
      Key: key,
      ConsistentRead: true
    })
  });
  const migrationComplete = marker.Item?.migration_complete?.S === 'true';
  const migrationStateExists = Boolean(marker.Item?.migration_complete);
  const previousSortKey = textAttr(marker.Item?.last_sort_key);
  const page = await sendBudgetedQuery({
    state,
    readBudget,
    limit: CONVERSATION_LIST_INDEX_MIGRATION_BATCH_SIZE,
    command: new QueryCommand({
      TableName: state.config.runtimeTable,
      KeyConditionExpression: previousSortKey
        ? 'pk = :pk AND sk > :after'
        : 'pk = :pk AND begins_with(sk, :turn)',
      ExpressionAttributeValues: previousSortKey
        ? { ':pk': s(`CONVS#${legacyScopeKey}`), ':after': s(previousSortKey) }
        : { ':pk': s(`CONVS#${legacyScopeKey}`), ':turn': s('TURN#') },
      ConsistentRead: true,
      Limit: CONVERSATION_LIST_INDEX_MIGRATION_BATCH_SIZE,
      ScanIndexForward: true
    })
  });
  const items = page.Items || [];
  if (migrationComplete && items.length === 0 && !page.LastEvaluatedKey) return true;
  const conversationIds = new Set();
  for (const item of items) {
    const turn = parseJsonAttr(item.turn_json);
    if (!turn || !canReadExactRuntimeScopedRecord(turn.identity_scope, identityScope)) continue;
    const conversationId = sanitizeRuntimeString(turn.conversation_id || '', 180);
    if (!conversationId) continue;
    await updateConversationListMarker({
      state,
      turn,
      scopeKey: exactScopeKey,
      conversationId,
      readBudget,
      refreshIndex: false
    });
    conversationIds.add(conversationId);
  }
  for (const conversationId of conversationIds) {
    await refreshConversationListIndex({
      state,
      scopeKey: exactScopeKey,
      conversationId,
      readBudget
    });
  }

  const lastSortKey = textAttr(items.at(-1)?.sk);
  const complete = !page.LastEvaluatedKey;
  const expiresAt = ttlAttribute(Date.now() / 1_000, state.config.retentionDays).expires_at;
  const expressionAttributeValues = {
    ':entity_type': s('conversation_list_index_migration'),
    ':complete': s(complete ? 'true' : 'false'),
    ':current': s(migrationComplete ? 'true' : 'false'),
    ...(expiresAt ? { ':expires_at': expiresAt } : {}),
    ...(previousSortKey ? { ':previous': s(previousSortKey) } : {}),
    ...(lastSortKey ? { ':last': s(lastSortKey) } : {})
  };
  const updateExpression = `SET entity_type = :entity_type, migration_complete = :complete${lastSortKey
    ? ', last_sort_key = :last'
    : ''}${expiresAt ? ', expires_at = :expires_at' : ''}`;
  const conditionExpression = previousSortKey
    ? 'last_sort_key = :previous AND migration_complete = :current'
    : migrationStateExists
        ? 'attribute_not_exists(last_sort_key) AND migration_complete = :current'
        : 'attribute_not_exists(last_sort_key) AND attribute_not_exists(migration_complete)';
  try {
    await state.getClient().send(new UpdateItemCommand({
      TableName: state.config.runtimeTable,
      Key: key,
      UpdateExpression: updateExpression,
      ConditionExpression: conditionExpression,
      ExpressionAttributeValues: expressionAttributeValues
    }));
    return complete;
  } catch (error) {
    if (!isConditionalCheckFailed(error)) throw error;
    const latest = await sendBudgetedGet({
      state,
      readBudget,
      command: new GetItemCommand({
        TableName: state.config.runtimeTable,
        Key: key,
        ConsistentRead: true
      })
    });
    return latest.Item?.migration_complete?.S === 'true';
  }
}

async function getDynamoDbConversation({
  state,
  input = {},
  maxScannedTurns = null,
  readBudget = null
}) {
  const requestId = sanitizeRuntimeString(input.request_id || input.requestId || crypto.randomUUID(), 120);
  const conversationId = sanitizeRuntimeString(input.conversation_id || input.conversationId || '', 180);
  const authContext = input.auth_context || input.authContext || {};
  const exactIdentityScope = input.exact_identity_scope === true
    || input.exactIdentityScope === true;
  const canReadTurn = exactIdentityScope
    ? canReadExactRuntimeScopedRecord
    : canReadRuntimeScopedRecord;
  const requestedLimit = Number(input.limit);
  const memoryLimit = Number.isInteger(requestedLimit) && requestedLimit > 0
    ? Math.min(requestedLimit, 100)
    : null;
  if (!conversationId) {
    return {
      schema_version: 'assistant.conversation.detail.v1',
      request_id: requestId,
      conversation_id: '',
      turns: [],
      ...(input.page_direction === 'forward' ? {
        pagination: { limit: memoryLimit || 50, returned: 0, has_more: false, next_cursor: null }
      } : {}),
      source: 'dynamodb-conversation-store'
    };
  }

  if (input.page_direction === 'forward' || input.cursor) {
    return getDynamoDbConversationPage({
      state,
      input,
      conversationId,
      requestId,
      authContext,
      exactIdentityScope,
      canReadTurn,
      limit: memoryLimit || 50,
      maxScannedTurns,
      readBudget
    });
  }

  const scopeKeys = scopeIndexKeysForRequester(authContext, {
    exact: exactIdentityScope
  });
  const scopedPartitionKeys = [
    ...scopeKeys.map(scopeKey => `CONV#${conversationId}#${scopeKey}`),
  ];
  const legacyPartitionKey = `CONV#${conversationId}`;
  const scopedTurns = [];
  const seenTurnIds = new Set();
  let scannedTurns = 0;
  for (const pk of new Set(scopedPartitionKeys)) {
    let ExclusiveStartKey;
    let matchingTurns = 0;
    do {
      const remainingBudget = maxScannedTurns === null
        ? null
        : maxScannedTurns - scannedTurns;
      const readLimit = readBudget === null
        ? 200
        : Math.max(1, readBudget.remaining - 1);
      let queryLimit = Math.min(memoryLimit || 200, readLimit);
      if (remainingBudget !== null) {
        queryLimit = Math.min(queryLimit, Math.max(1, remainingBudget + 1));
      }
      const command = new QueryCommand({
        TableName: state.config.runtimeTable,
        KeyConditionExpression: 'pk = :pk AND begins_with(sk, :turn)',
        ExpressionAttributeValues: {
          ':pk': s(pk),
          ':turn': s('TURN#')
        },
        Limit: queryLimit,
        ScanIndexForward: memoryLimit === null,
        ConsistentRead: true,
        ...(ExclusiveStartKey ? { ExclusiveStartKey } : {})
      });
      const result = await sendBudgetedQuery({
        state,
        command,
        readBudget,
        limit: queryLimit
      });
      scannedTurns += (result.Items || []).length;
      if (maxScannedTurns !== null && scannedTurns > maxScannedTurns) {
        throw dynamoStoreError('conversation_history_query_too_large', 503);
      }
      const readable = (result.Items || [])
        .map(item => parseJsonAttr(item.turn_json))
        .filter(Boolean)
        .filter(turn => canReadTurn(turn.identity_scope, authContext))
        .filter(turn => turn.id && !seenTurnIds.has(turn.id));
      const selected = memoryLimit === null
        ? readable
        : readable.slice(0, Math.max(0, memoryLimit - matchingTurns));
      for (const turn of selected) {
        seenTurnIds.add(turn.id);
        scopedTurns.push(turn);
        matchingTurns += 1;
      }
      ExclusiveStartKey = result.LastEvaluatedKey;
    } while (ExclusiveStartKey && (memoryLimit === null || matchingTurns < memoryLimit));
  }

  const needsLegacyFallback = memoryLimit === null || scopedTurns.length < memoryLimit;
  if (needsLegacyFallback) {
    let ExclusiveStartKey;
    let matchingTurns = 0;
    do {
      const remainingBudget = maxScannedTurns === null
        ? null
        : maxScannedTurns - scannedTurns;
      const readLimit = readBudget === null
        ? 200
        : Math.max(1, readBudget.remaining - 1);
      let queryLimit = Math.min(memoryLimit === null ? 200 : memoryLimit, readLimit);
      if (remainingBudget !== null) {
        queryLimit = Math.min(queryLimit, Math.max(1, remainingBudget + 1));
      }
      const result = await sendBudgetedQuery({
        state,
        command: new QueryCommand({
          TableName: state.config.runtimeTable,
          KeyConditionExpression: 'pk = :pk AND begins_with(sk, :turn)',
          ExpressionAttributeValues: {
            ':pk': s(legacyPartitionKey),
            ':turn': s('TURN#')
          },
          Limit: queryLimit,
          ScanIndexForward: memoryLimit === null,
          ...(ExclusiveStartKey ? { ExclusiveStartKey } : {})
        }),
        readBudget,
        limit: queryLimit
      });
      const items = result.Items || [];
      scannedTurns += items.length;
      if (maxScannedTurns !== null && scannedTurns > maxScannedTurns) {
        throw dynamoStoreError('conversation_history_query_too_large', 503);
      }
      const readable = items
        .map(item => parseJsonAttr(item.turn_json))
        .filter(Boolean)
        .filter(turn => canReadTurn(turn.identity_scope, authContext))
        .filter(turn => turn.id && !seenTurnIds.has(turn.id));
      const remainingTurns = memoryLimit === null
        ? readable.length
        : Math.max(0, memoryLimit - scopedTurns.length);
      for (const turn of readable.slice(0, remainingTurns)) {
        seenTurnIds.add(turn.id);
        scopedTurns.push(turn);
        matchingTurns += 1;
      }
      ExclusiveStartKey = result.LastEvaluatedKey;
    } while (
      ExclusiveStartKey
      && (memoryLimit === null || scopedTurns.length < memoryLimit)
    );
  }

  const uniqueTurns = [...new Map(scopedTurns.map(turn => [turn.id, turn])).values()];
  const orderedTurns = uniqueTurns.sort((left, right) => (
    String(left.received_at || '').localeCompare(String(right.received_at || ''))
      || String(left.id || '').localeCompare(String(right.id || ''))
  ));
  const turns = memoryLimit === null
    ? orderedTurns
    : orderedTurns.slice(-memoryLimit);

  return {
    schema_version: 'assistant.conversation.detail.v1',
    request_id: requestId,
    conversation_id: conversationId,
    turns: turns.map(publicConversationTurn),
    source: 'dynamodb-conversation-store'
  };
}

async function getDynamoDbConversationPage({
  state,
  input,
  conversationId,
  requestId,
  authContext,
  exactIdentityScope,
  canReadTurn,
  limit,
  maxScannedTurns,
  readBudget
}) {
  const cursor = decodeTurnCursor(input.cursor || '');
  const afterSortKey = cursor
    ? `TURN#${cursor.received_at}#${cursor.id}`
    : null;
  const scopeKeys = scopeIndexKeysForRequester(authContext, {
    exact: exactIdentityScope
  });
  const scopedPartitionKeys = scopeKeys.map(scopeKey => `CONV#${conversationId}#${scopeKey}`);
  const legacyPartitionKey = `CONV#${conversationId}`;
  const turnsById = new Map();
  let scannedTurns = 0;

  for (const pk of new Set(scopedPartitionKeys)) {
    let ExclusiveStartKey;
    let matchingTurns = 0;
    do {
      const stillNeeded = limit + 1 - matchingTurns;
      const budgetLimit = readBudget === null
        ? 200
        : Math.max(1, readBudget.remaining - 1);
      const scanLimit = maxScannedTurns === null
        ? 200
        : Math.max(1, maxScannedTurns - scannedTurns + 1);
      const queryLimit = Math.min(stillNeeded, budgetLimit, scanLimit);
      const command = new QueryCommand({
        TableName: state.config.runtimeTable,
        KeyConditionExpression: afterSortKey
          ? 'pk = :pk AND sk > :after'
          : 'pk = :pk AND begins_with(sk, :turn)',
        ExpressionAttributeValues: afterSortKey
          ? { ':pk': s(pk), ':after': s(afterSortKey) }
          : { ':pk': s(pk), ':turn': s('TURN#') },
        Limit: queryLimit,
        ScanIndexForward: true,
        ...(ExclusiveStartKey ? { ExclusiveStartKey } : {})
      });
      const result = await sendBudgetedQuery({
        state,
        command,
        readBudget,
        limit: queryLimit
      });
      const items = result.Items || [];
      scannedTurns += items.length;
      if (maxScannedTurns !== null && scannedTurns > maxScannedTurns) {
        throw dynamoStoreError('conversation_history_query_too_large', 503);
      }
      const readable = items
        .map(item => parseJsonAttr(item.turn_json))
        .filter(Boolean)
        .filter(turn => canReadTurn(turn.identity_scope, authContext))
        .filter(turn => !cursor || compareTurns(turn, cursor) > 0)
        .filter(turn => turn.id);
      for (const turn of readable.slice(0, stillNeeded)) {
        if (!turnsById.has(turn.id)) turnsById.set(turn.id, turn);
        matchingTurns += 1;
      }
      ExclusiveStartKey = result.LastEvaluatedKey;
    } while (ExclusiveStartKey && matchingTurns < limit + 1);
  }

  {
    let ExclusiveStartKey;
    let matchingTurns = 0;
    do {
      const stillNeeded = limit + 1 - matchingTurns;
      const budgetLimit = readBudget === null
        ? 200
        : Math.max(1, readBudget.remaining - 1);
      const scanLimit = maxScannedTurns === null
        ? 200
        : Math.max(1, maxScannedTurns - scannedTurns + 1);
      const queryLimit = Math.min(stillNeeded, budgetLimit, scanLimit);
      const result = await sendBudgetedQuery({
        state,
        command: new QueryCommand({
          TableName: state.config.runtimeTable,
          KeyConditionExpression: afterSortKey
            ? 'pk = :pk AND sk > :after'
            : 'pk = :pk AND begins_with(sk, :turn)',
          ExpressionAttributeValues: afterSortKey
            ? { ':pk': s(legacyPartitionKey), ':after': s(afterSortKey) }
            : { ':pk': s(legacyPartitionKey), ':turn': s('TURN#') },
          Limit: queryLimit,
          ScanIndexForward: true,
          ...(ExclusiveStartKey ? { ExclusiveStartKey } : {})
        }),
        readBudget,
        limit: queryLimit
      });
      const items = result.Items || [];
      scannedTurns += items.length;
      if (maxScannedTurns !== null && scannedTurns > maxScannedTurns) {
        throw dynamoStoreError('conversation_history_query_too_large', 503);
      }
      const readable = items
        .map(item => parseJsonAttr(item.turn_json))
        .filter(Boolean)
        .filter(turn => canReadTurn(turn.identity_scope, authContext))
        .filter(turn => !cursor || compareTurns(turn, cursor) > 0)
        .filter(turn => turn.id && !turnsById.has(turn.id));
      for (const turn of readable.slice(0, stillNeeded)) {
        turnsById.set(turn.id, turn);
        matchingTurns += 1;
      }
      ExclusiveStartKey = result.LastEvaluatedKey;
    } while (ExclusiveStartKey && matchingTurns < limit + 1);
  }

  const orderedTurns = [...turnsById.values()].sort(compareTurns);
  const turns = orderedTurns.slice(0, limit);
  const hasMore = orderedTurns.length > limit;
  return {
    schema_version: 'assistant.conversation.detail.v1',
    request_id: requestId,
    conversation_id: conversationId,
    turns: turns.map(publicConversationTurn),
    pagination: {
      limit,
      returned: turns.length,
      has_more: hasMore,
      next_cursor: hasMore ? encodeTurnCursor(turns.at(-1)) : null
    },
    source: 'dynamodb-conversation-store'
  };
}

async function summarizeDynamoDbConversations({
  state,
  input = {},
  maxScannedTurns = MAX_CONVERSATION_SUMMARY_SCAN_TURNS,
  readBudget = null
}) {
  const requestId = sanitizeRuntimeString(input.request_id || input.requestId || crypto.randomUUID(), 120);
  const limit = clampNumber(input.limit, 1, 500, 200);
  const authContext = input.auth_context || input.authContext || {};
  const turns = (await queryScopedConversationTurns({
    state,
    authContext,
    maxTurns: maxScannedTurns,
    readBudget
  }))
    .filter(turn => canReadRuntimeScopedRecord(turn.identity_scope, authContext))
    .sort((a, b) => String(b.received_at || '').localeCompare(String(a.received_at || '')))
    .slice(0, limit);
  const intentCounts = countBy(turns, turn => turn.intent || 'unknown');
  const pageCounts = countBy(turns, turn => turn.page_context?.product_area || 'unknown');
  const questionCounts = countBy(turns, turn => normalizeQuestionKey(turn.question));
  const skillCandidates = topEntries(questionCounts)
    .filter(item => item.count > 1 || turns.some(turn => normalizeQuestionKey(turn.question) === item.value && turn.fallback))
    .slice(0, 12)
    .map(item => ({
      question: item.value,
      count: item.count,
      reason: item.count > 1 ? 'repeated_question' : 'fallback_answer',
      suggested_destination: item.count > 2 ? 'skill_or_playbook_candidate' : 'qa_knowledge_candidate'
    }));

  return {
    schema_version: 'assistant.conversation_insights.v1',
    request_id: requestId,
    totals: {
      turns: turns.length,
      fallback: turns.filter(turn => turn.fallback).length
    },
    top_intents: topEntries(intentCounts).slice(0, 12),
    top_product_areas: topEntries(pageCounts).slice(0, 12),
    top_questions: topEntries(questionCounts).slice(0, 20),
    skill_candidates: skillCandidates,
    source: 'dynamodb-conversation-store'
  };
}

async function queryScopedConversationTurns({
  state,
  authContext,
  exactIdentityScope = false,
  maxTurns = null,
  readBudget = null
}) {
  return queryScopedRuntimeJson({
    state,
    indexPrefix: 'CONVS',
    authContext,
    exactIdentityScope,
    jsonField: 'turn_json',
    maxResults: maxTurns,
    readBudget
  });
}

async function queryConversationTurnPage({
  state,
  scopeKey,
  beforeSortKey = null,
  limit,
  readBudget
}) {
  const command = new QueryCommand({
    TableName: state.config.runtimeTable,
    KeyConditionExpression: beforeSortKey
      ? 'pk = :pk AND sk < :before'
      : 'pk = :pk AND begins_with(sk, :turn)',
    ExpressionAttributeValues: beforeSortKey
      ? {
          ':pk': s(`CONVS#${scopeKey}`),
          ':before': s(beforeSortKey)
        }
      : {
          ':pk': s(`CONVS#${scopeKey}`),
          ':turn': s('TURN#')
        },
    Limit: limit,
    ScanIndexForward: false
  });
  const result = await sendBudgetedQuery({ state, command, readBudget, limit });
  return {
    items: (result.Items || [])
      .map(item => ({
        turn: parseJsonAttr(item.turn_json),
        sort_key: textAttr(item.sk),
        scope_key: scopeKey
      }))
      .filter(item => item.turn && item.sort_key),
    has_more: Boolean(result.LastEvaluatedKey)
  };
}

function createDynamoReadBudget(maxUnits) {
  let remaining = Math.max(0, Math.floor(Number(maxUnits) || 0));
  return {
    get remaining() {
      return remaining;
    },
    reserve(units) {
      const amount = Math.max(0, Math.floor(Number(units) || 0));
      if (amount > remaining) {
        throw dynamoStoreError('conversation_history_query_too_large', 503);
      }
      remaining -= amount;
    },
    refund(units) {
      remaining += Math.max(0, Math.floor(Number(units) || 0));
    }
  };
}

async function sendBudgetedQuery({ state, command, readBudget, limit }) {
  if (!readBudget) return state.getClient().send(command);
  readBudget.reserve(limit + 1);
  try {
    const result = await state.getClient().send(command);
    const itemCount = (result.Items || []).length;
    if (itemCount > limit) {
      throw dynamoStoreError('conversation_history_query_too_large', 503);
    }
    readBudget.refund(limit - itemCount);
    return result;
  } catch (error) {
    if (error?.code === 'conversation_history_query_too_large') throw error;
    throw error;
  }
}

async function sendBudgetedGet({ state, command, readBudget }) {
  if (!readBudget) return state.getClient().send(command);
  readBudget.reserve(2);
  const result = await state.getClient().send(command);
  if (!result.Item) readBudget.refund(1);
  return result;
}

async function readConversationListMarker({ state, scopeKey, conversationId, readBudget }) {
  const result = await sendBudgetedGet({
    state,
    readBudget,
    command: new GetItemCommand({
    TableName: state.config.runtimeTable,
    Key: conversationListMarkerKey(scopeKey, conversationId),
    ConsistentRead: true
    })
  });
  if (!result.Item) return null;
  return {
    latest_sort_key: textAttr(result.Item.latest_sort_key),
    first_sort_key: textAttr(result.Item.first_sort_key),
    latest_turn: parseJsonAttr(result.Item.latest_turn_json),
    turn_count: Number(result.Item.turn_count?.N) || 0,
    list_index_sort_key: textAttr(result.Item.list_index_sort_key)
  };
}

async function refreshConversationListIndex({ state, scopeKey, conversationId, readBudget }) {
  const safeConversationId = sanitizeRuntimeString(conversationId || '', 180);
  if (!scopeKey || !safeConversationId) return;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const marker = await readConversationListMarker({
      state,
      scopeKey,
      conversationId: safeConversationId,
      readBudget
    });
    const summary = conversationListSummaryFromMarker(marker, safeConversationId);
    if (!summary || !marker.latest_sort_key) return;
    const nextSortKey = conversationListIndexSortKey(
      marker.latest_sort_key,
      safeConversationId
    );
    const previousSortKey = marker.list_index_sort_key;
    const expressionAttributeValues = {
      ':latest': s(marker.latest_sort_key),
      ':next': s(nextSortKey),
      ...(previousSortKey ? { ':previous': s(previousSortKey) } : {})
    };
    const transactItems = [
      {
        Update: {
          TableName: state.config.runtimeTable,
          Key: conversationListMarkerKey(scopeKey, safeConversationId),
          UpdateExpression: 'SET list_index_sort_key = :next',
          ConditionExpression: previousSortKey
            ? 'latest_sort_key = :latest AND list_index_sort_key = :previous'
            : 'latest_sort_key = :latest AND attribute_not_exists(list_index_sort_key)',
          ExpressionAttributeValues: expressionAttributeValues
        }
      }
    ];
    if (previousSortKey && previousSortKey !== nextSortKey) {
      transactItems.push({
        Delete: {
          TableName: state.config.runtimeTable,
          Key: conversationListIndexKey(scopeKey, previousSortKey)
        }
      });
    }
    transactItems.push({
      Put: {
        TableName: state.config.runtimeTable,
            Item: conversationListIndexItem(scopeKey, safeConversationId, nextSortKey, {
              ...summary,
              list_sort_key: nextSortKey
            }, state.config.retentionDays)
      }
    });
    try {
      await state.getClient().send(new TransactWriteItemsCommand({ TransactItems: transactItems }));
      return;
    } catch (error) {
      if (error?.name !== 'TransactionCanceledException' || attempt === 2) {
        throw dynamoStoreError('conversation_summary_index_update_failed', 503);
      }
    }
  }
}

async function updateConversationListMarkers({ state, turns, readBudget }) {
  const conversationId = sanitizeRuntimeString(turns?.[0]?.conversation_id || '', 180);
  if (!conversationId) return;
  const turnsByScopeKey = new Map();
  for (const turn of turns || []) {
    for (const scopeKey of new Set([
      scopeIndexKey(turn.identity_scope),
      exactScopeIndexKey(turn.identity_scope)
    ].filter(Boolean))) {
      const scopedTurns = turnsByScopeKey.get(scopeKey) || [];
      scopedTurns.push(turn);
      turnsByScopeKey.set(scopeKey, scopedTurns);
    }
  }
  for (const [scopeKey, scopeTurns] of turnsByScopeKey) {
    const scopedTurns = scopeTurns.sort(compareTurns);
    const first = scopedTurns[0];
    const latest = scopedTurns.at(-1);
    if (!first || !latest) continue;
    await updateConversationListMarker({
      state,
      scopeKey,
      conversationId,
      summary: {
        latest: conversationListMarkerTurn(latest),
        turnCount: scopedTurns.length,
        firstSortKey: `TURN#${first.received_at}#${first.id}`,
        latestSortKey: `TURN#${latest.received_at}#${latest.id}`
      },
      readBudget
    });
  }
}

async function updateConversationListMarker(options = {}) {
  const {
    state,
    turn,
    conversationId = turn?.conversation_id,
    summary = null,
    readBudget = null,
    refreshIndex = true
  } = options;
  if (options.scopeKey === undefined && turn) {
    const scopeKeys = new Set([
      scopeIndexKey(turn.identity_scope),
      exactScopeIndexKey(turn.identity_scope)
    ].filter(Boolean));
    for (const scopeKey of scopeKeys) {
      await updateConversationListMarker({ ...options, scopeKey });
    }
    return;
  }
  const scopeKey = options.scopeKey || '';
  const safeConversationId = sanitizeRuntimeString(conversationId || '', 180);
  if (!scopeKey || !safeConversationId) return;
  if (summary) {
    const expiresAt = ttlAttribute(summary.latest.received_at, state.config.retentionDays).expires_at;
    try {
      readBudget?.reserve(1);
      await state.getClient().send(new UpdateItemCommand({
        TableName: state.config.runtimeTable,
        Key: conversationListMarkerKey(scopeKey, safeConversationId),
        UpdateExpression: 'SET entity_type = :entity_type, first_sort_key = :first_sort_key, latest_sort_key = :latest_sort_key, latest_turn_json = :latest_turn_json, turn_count = :turn_count, latest_question = :latest_question, latest_answer = :latest_answer, summary = :summary' + (expiresAt ? ', expires_at = :expires_at' : '') + ' REMOVE first_turn_json, title, title_sort_key',
        ConditionExpression: '(attribute_not_exists(latest_sort_key) OR latest_sort_key <= :latest_sort_key) AND (attribute_not_exists(turn_count) OR turn_count = :turn_count)',
        ExpressionAttributeValues: {
          ':entity_type': s('conversation_list_marker'),
          ':first_sort_key': s(summary.firstSortKey),
          ':latest_sort_key': s(summary.latestSortKey),
          ':latest_turn_json': json(summary.latest),
          ':turn_count': n(summary.turnCount),
          ':latest_question': s(summarizeText(summary.latest.question, 180)),
          ':latest_answer': s(summarizeText(summary.latest.answer, 220)),
          ':summary': s(summarizeText(summary.latest.answer || summary.latest.question, 220)),
          ...(expiresAt ? { ':expires_at': expiresAt } : {})
        }
      }));
    } catch (error) {
      if (!isConditionalCheckFailed(error)) throw error;
    }
    if (refreshIndex) {
      await refreshConversationListIndex({
        state,
        scopeKey,
        conversationId: safeConversationId,
        readBudget
      });
    }
    return;
  }

  const sortKey = `TURN#${turn.received_at}#${turn.id}`;
  try {
    await state.getClient().send(new TransactWriteItemsCommand({
      TransactItems: [
        {
          Put: {
            TableName: state.config.runtimeTable,
        Item: conversationListTurnCountMarker(scopeKey, safeConversationId, turn, state.config.retentionDays),
            ConditionExpression: 'attribute_not_exists(pk)'
          }
        },
        {
          Update: {
            TableName: state.config.runtimeTable,
            Key: conversationListMarkerKey(scopeKey, safeConversationId),
            UpdateExpression: 'SET entity_type = if_not_exists(entity_type, :entity_type) ADD turn_count :one',
            ExpressionAttributeValues: {
              ':entity_type': s('conversation_list_marker'),
              ':one': n(1)
            }
          }
        }
      ]
    }));
  } catch (error) {
    if (error?.name !== 'TransactionCanceledException') throw error;
    const duplicate = await state.getClient().send(new GetItemCommand({
      TableName: state.config.runtimeTable,
      Key: conversationListTurnCountMarker(scopeKey, safeConversationId, turn),
      ConsistentRead: true
    }));
    if (!duplicate.Item) throw error;
  }

  try {
    readBudget?.reserve(1);
  await state.getClient().send(new UpdateItemCommand({
    TableName: state.config.runtimeTable,
    Key: conversationListMarkerKey(scopeKey, safeConversationId),
    UpdateExpression: 'SET entity_type = :entity_type, first_sort_key = :sort_key REMOVE first_turn_json, title, title_sort_key',
    ConditionExpression: '(attribute_not_exists(first_sort_key) AND attribute_not_exists(latest_sort_key)) OR first_sort_key > :sort_key',
    ExpressionAttributeValues: {
      ':entity_type': s('conversation_list_marker'),
      ':sort_key': s(sortKey)
    }
  }));
  } catch (error) {
    if (!isConditionalCheckFailed(error)) throw error;
  }

  try {
    readBudget?.reserve(1);
    const expiresAt = ttlAttribute(turn.received_at, state.config.retentionDays).expires_at;
    await state.getClient().send(new UpdateItemCommand({
      TableName: state.config.runtimeTable,
      Key: conversationListMarkerKey(scopeKey, safeConversationId),
      UpdateExpression: 'SET entity_type = :entity_type, latest_sort_key = :sort_key, latest_turn_json = :turn_json, latest_question = :question, latest_answer = :answer, summary = :summary' + (expiresAt ? ', expires_at = :expires_at' : '') + ' REMOVE first_turn_json, title, title_sort_key',
      ConditionExpression: 'attribute_not_exists(latest_sort_key) OR latest_sort_key < :sort_key',
      ExpressionAttributeValues: {
        ':entity_type': s('conversation_list_marker'),
        ':sort_key': s(sortKey),
        ':turn_json': json(conversationListMarkerTurn(turn)),
        ':question': s(summarizeText(turn.question, 180)),
        ':answer': s(summarizeText(turn.answer, 220)),
        ':summary': s(summarizeText(turn.answer || turn.question, 220)),
        ...(expiresAt ? { ':expires_at': expiresAt } : {}),
      }
    }));
  } catch (error) {
    if (!isConditionalCheckFailed(error)) throw error;
  }
  if (refreshIndex) {
    await refreshConversationListIndex({
      state,
      scopeKey,
      conversationId: safeConversationId,
      readBudget
    });
  }
}

function conversationListSummaryFromMarker(marker, conversationId) {
  if (!marker?.latest_turn) return null;
  const latest = marker.latest_turn;
  const latestQuestion = sanitizePageContextText(latest.question || '', 180);
  const latestAnswer = sanitizePageContextText(latest.answer || '', 220);
  const title = latestQuestion || summarizeText(latestAnswer || conversationId, 180);
  const summary = sanitizePageContextText(
    latestAnswer || latestQuestion || title,
    220
  );
  return {
    ...conversationTurnSummary(latest),
    conversation_id: conversationId,
    created_at: conversationCreatedAt(marker.first_sort_key),
    updated_at: latest.received_at || '',
    turn_count: Math.max(1, marker.turn_count || 1),
    title,
    question: title,
    summary,
    answer_preview: summary,
    list_sort_key: marker.list_index_sort_key || conversationListIndexSortKey(
      marker.latest_sort_key,
      conversationId
    )
  };
}

function conversationCreatedAt(firstSortKey = '') {
  const value = String(firstSortKey || '');
  if (!value.startsWith('TURN#')) return '';
  const lastSeparator = value.lastIndexOf('#');
  return lastSeparator > 5 ? value.slice(5, lastSeparator) : '';
}

function conversationListMarkerTurn(turn = {}) {
  return {
    schema_version: 'assistant.conversation_turn.v1',
    id: sanitizeRuntimeString(turn.id || '', 180),
    conversation_id: sanitizeRuntimeString(turn.conversation_id || '', 180),
    session_id: isRouteSafeConversationId(turn.session_id)
      ? sanitizeRuntimeString(turn.session_id, 160)
      : '',
    request_id: safeCorrelationId(turn.request_id),
    received_at: sanitizeRuntimeString(turn.received_at || '', 80),
    page_context: sanitizePageContext(turn.page_context || {}),
    question: sanitizePageContextText(turn.question || '', 4_000),
    answer: sanitizePageContextText(turn.answer || '', 4_000),
    intent: sanitizeRuntimeString(turn.intent || '', 120),
    mode: sanitizeRuntimeString(turn.mode || 'answer', 80),
    fallback: Boolean(turn.fallback),
    model: {
      status: sanitizeRuntimeString(turn.model?.status || '', 80),
      model: sanitizeRuntimeString(turn.model?.model || '', 120),
      latency_ms: Number.isFinite(Number(turn.model?.latency_ms))
        ? Number(turn.model.latency_ms)
        : null
    },
    answer_source: sanitizeRuntimeString(turn.answer_source || '', 180),
    knowledge_count: Array.isArray(turn.knowledge) ? turn.knowledge.length : 0,
    knowledge: []
  };
}

function conversationListMarkerKey(scopeKey, conversationId) {
  return {
    pk: s(`CONVLIST#${scopeKey}#${hashText(conversationId)}`),
    sk: s('LATEST')
  };
}

function conversationListIndexMigrationKey(scopeKey) {
  return {
    pk: s(`CONVMIG#${hashText(scopeKey)}`),
    sk: s('STATE')
  };
}

function conversationListIndexSortKey(latestSortKey, conversationId) {
  return `CONV#${latestSortKey}#${encodeURIComponent(conversationId)}`;
}

function conversationListIndexKey(scopeKey, sortKey) {
  return {
    pk: s(`CONVL#${scopeKey}`),
    sk: s(sortKey)
  };
}

function conversationListIndexItem(scopeKey, conversationId, sortKey, summary, retentionDays) {
  return {
    ...conversationListIndexKey(scopeKey, sortKey),
    entity_type: s('conversation_list_index'),
    conversation_id: s(conversationId),
    summary_json: json(summary),
    ...ttlAttribute(summary.updated_at, retentionDays)
  };
}

function conversationListTurnCountMarker(scopeKey, conversationId, turn, retentionDays) {
  return {
    pk: s(`CONVCOUNT#${scopeKey}#${hashText(conversationId)}#${hashText(turn.id)}`),
    sk: s('COUNTED'),
    entity_type: s('conversation_turn_count_marker'),
    ...ttlAttribute(turn.received_at, retentionDays)
  };
}

async function queryScopedRuntimeJson({
  state,
  indexPrefix,
  authContext,
  exactIdentityScope = false,
  jsonField,
  maxResults = null,
  readBudget = null
}) {
  const scopeKeys = scopeIndexKeysForRequester(authContext, {
    exact: exactIdentityScope
  });
  if (scopeKeys.length === 0) return [];
  const result = [];
  for (const scopeKey of scopeKeys) {
    const remaining = maxResults === null ? null : maxResults - result.length;
    if (remaining !== null && remaining < 0) {
      throw dynamoStoreError('conversation_history_query_too_large', 503);
    }
    result.push(...await queryRuntimePartitionJson({
      state,
      pk: `${indexPrefix}#${scopeKey}`,
      jsonField,
      maxResults: remaining,
      readBudget
    }));
  }
  return result;
}

async function queryRuntimePartitionJson({
  state,
  pk,
  jsonField,
  maxResults = null,
  readBudget = null
}) {
  const items = [];
  let ExclusiveStartKey;
  do {
    const remainingWithOverflowProbe = maxResults === null
      ? null
      : Math.max(1, maxResults - items.length + 1);
    const remainingBudgetLimit = readBudget === null
      ? null
      : Math.max(1, readBudget.remaining - 1);
    const boundedQuery = maxResults !== null || readBudget !== null;
    const queryLimit = boundedQuery
      ? Math.min(
          200,
          remainingWithOverflowProbe ?? 200,
          remainingBudgetLimit ?? 200
        )
      : null;
    const result = await sendBudgetedQuery({
      state,
      readBudget,
      limit: queryLimit ?? 0,
      command: new QueryCommand({
        TableName: state.config.runtimeTable,
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: {
          ':pk': s(pk)
        },
        ScanIndexForward: false,
        ...(queryLimit === null ? {} : { Limit: queryLimit }),
        ...(ExclusiveStartKey ? { ExclusiveStartKey } : {})
      })
    });
    items.push(...(result.Items || []));
    if (maxResults !== null && items.length > maxResults) {
      throw dynamoStoreError('conversation_history_query_too_large', 503);
    }
    ExclusiveStartKey = result.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items.map(item => parseJsonAttr(item[jsonField])).filter(Boolean);
}

async function countRuntimeItems({ client, tableName, entityType }) {
  const result = await client.send(new ScanCommand({
    TableName: tableName,
    Select: 'COUNT',
    FilterExpression: 'entity_type = :entity_type',
    ExpressionAttributeValues: {
      ':entity_type': s(entityType)
    }
  }));
  return Number(result.Count || 0);
}

async function putRuntimeItem({ state, item }) {
  await state.getClient().send(new PutItemCommand({
    TableName: state.config.runtimeTable,
    Item: item
  }));
}

async function putRuntimeItems({ state, items = [] }) {
  if (items.length === 0) return;
  if (items.length === 1) {
    await putRuntimeItem({ state, item: items[0] });
    return;
  }
  await state.getClient().send(new TransactWriteItemsCommand({
    TransactItems: items.map(item => ({
      Put: {
        TableName: state.config.runtimeTable,
        Item: item
      }
    }))
  }));
}

function runItem(run, idempotencyIndexKey, retentionDays) {
  const scope = identityScopeFromInput(run.input || {});
  return {
    pk: s(`RUN#${run.id}`),
    sk: s('RUN'),
    entity_type: s('run'),
    id: s(run.id),
    status: s(run.status),
    created_at: s(run.created_at),
    updated_at: s(run.updated_at),
    idempotency_key: s(run.idempotency_key || ''),
    idempotency_index_key: s(idempotencyIndexKey || ''),
    tenant_id: s(scope.tenant_id || ''),
    account_id: s(scope.account_id || ''),
    user_id: s(scope.user_id || ''),
    scoped: n(scope.scoped ? 1 : 0),
    run_json: json(run),
    ...ttlAttribute(run.created_at, retentionDays)
  };
}

function idempotencyItem({ idempotencyIndexKey, runId, createdAt, retentionDays }) {
  return {
    pk: s(`IDEMPOTENCY#${idempotencyIndexKey}`),
    sk: s('RUN'),
    entity_type: s('run_idempotency'),
    idempotency_index_key: s(idempotencyIndexKey),
    run_id: s(runId),
    created_at: s(createdAt),
    ...ttlAttribute(createdAt, retentionDays)
  };
}

function interactionReservationItem({
  interactionKey,
  token,
  requestHash,
  requestId,
  reservedAt,
  leaseExpiresAt,
  retentionDays
}) {
  return {
    ...interactionReceiptKeyAttributes(interactionKey),
    entity_type: s('assistant_interaction'),
    status: s('processing'),
    reservation_token: s(token),
    request_hash: s(requestHash),
    request_id: s(requestId),
    reserved_at: s(reservedAt),
    lease_expires_at: n(leaseExpiresAt),
    ...ttlAttribute(reservedAt, retentionDays)
  };
}

function interactionReceiptFinalization({
  tableName,
  reservation,
  requestId,
  turnId,
  receivedAt,
  terminalStatus,
  publicResponse,
  httpStatus,
  retentionDays
}) {
  if (!reservation) return null;
  const expiresAt = ttlAttribute(receivedAt, retentionDays).expires_at;
  return {
    Update: {
      TableName: tableName,
      Key: interactionReceiptKeyAttributes(reservation.interactionKey),
      UpdateExpression: [
        'SET #status = :completed',
        'request_id = :request_id',
        'turn_id = :turn_id',
        'received_at = :received_at',
        'completed_at = :completed_at',
        ...(expiresAt ? ['expires_at = :expires_at'] : []),
        'public_response_json = :public_response_json',
        'http_status = :http_status',
        'REMOVE reservation_token, lease_expires_at'
      ].join(', ').replace(', REMOVE', ' REMOVE'),
      ConditionExpression: 'reservation_token = :reservation_token AND #status = :processing',
      ExpressionAttributeNames: {
        '#status': 'status'
      },
      ExpressionAttributeValues: {
        ':completed': s(terminalStatus),
        ':processing': s('processing'),
        ':reservation_token': s(reservation.token),
        ':request_id': s(requestId),
        ':turn_id': s(turnId),
        ':received_at': s(receivedAt),
        ':completed_at': s(new Date().toISOString()),
        ...(expiresAt ? { ':expires_at': expiresAt } : {}),
        ':public_response_json': json(publicResponse || {}),
        ':http_status': n(httpStatus || 200)
      }
    }
  };
}

async function repairConversationListMarkerFromReceipt({
  state,
  endpoint,
  requestInput,
  existing,
  response
} = {}) {
  const turnId = textAttr(existing.turn_id);
  const receivedAt = textAttr(existing.received_at);
  if (!receivedAt || !requestInput || typeof requestInput !== 'object') return;
  const turn = turnId
    ? normalizeConversationTurn({
        id: turnId,
        received_at: receivedAt,
        endpoint,
        input: requestInput,
        answer: response
      })
    : await findConversationTurnForReceipt({
        state,
        requestId: textAttr(existing.request_id),
        receivedAt,
        requestInput
      });
  if (!turn) return;
  await updateConversationListMarker({ state, turn });
}

async function findConversationTurnForReceipt({
  state,
  requestId,
  receivedAt,
  requestInput
} = {}) {
  const scopeKey = scopeIndexKey(identityScopeFromInput(requestInput));
  if (!scopeKey || !requestId || !receivedAt) return null;
  let exclusiveStartKey;
  for (let page = 0; page < 3; page += 1) {
    const result = await state.getClient().send(new QueryCommand({
      TableName: state.config.runtimeTable,
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :sort_prefix)',
      ExpressionAttributeValues: {
        ':pk': s(`CONVS#${scopeKey}`),
        ':sort_prefix': s(`TURN#${receivedAt}#`)
      },
      ConsistentRead: true,
      Limit: 20,
      ...(exclusiveStartKey ? { ExclusiveStartKey: exclusiveStartKey } : {})
    }));
    const turn = (result.Items || [])
      .map(item => parseJsonAttr(item.turn_json))
      .find(item => item?.request_id === requestId && item?.received_at === receivedAt);
    if (turn) return turn;
    exclusiveStartKey = result.LastEvaluatedKey;
    if (!exclusiveStartKey) return null;
  }
  return null;
}

function interactionReceiptKeyAttributes(interactionKey) {
  return {
    pk: s(`INTERACTION#${interactionKey}`),
    sk: s('INTERACTION')
  };
}

function normalizeInteractionReservation(value = null) {
  if (!value || value.reserved !== true) return null;
  const interactionKey = sanitizeRuntimeString(value.interactionKey, 128);
  const token = sanitizeRuntimeString(value.token, 128);
  if (!interactionKey || !token) return null;
  return {
    reserved: true,
    interactionKey,
    token,
    requestHash: sanitizeRuntimeString(value.requestHash, 128)
  };
}

async function readInteractionReceipt({
  state,
  interactionKey
}) {
  const result = await state.getClient().send(new GetItemCommand({
    TableName: state.config.runtimeTable,
    Key: interactionReceiptKeyAttributes(interactionKey),
    ConsistentRead: true
  }));
  return result.Item || null;
}

function interactionTerminalStatus(conversation = {}) {
  const explicit = sanitizeRuntimeString(conversation.terminal_status, 24);
  if (['completed', 'degraded', 'failed'].includes(explicit)) return explicit;
  return conversation.public_response?.model_status?.degraded === true
    ? 'degraded'
    : 'completed';
}

function interactionRequestId(input = {}) {
  return sanitizeRuntimeString(
    input.request_id
      || input.requestId
      || input.idempotency_key
      || input.idempotencyKey,
    300
  );
}

function interactionRequestHash({
  endpoint = '',
  input = {}
} = {}) {
  return hashText(JSON.stringify(stableInteractionValue({
    endpoint: interactionEndpointDomain(sanitizeRuntimeString(endpoint, 120)),
    input
  })));
}

function stableInteractionValue(value, key = '') {
  if (['request_id', 'requestId', 'idempotency_key', 'idempotencyKey'].includes(key)) {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value.map(item => stableInteractionValue(item)).filter(item => item !== undefined);
  }
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map(itemKey => [itemKey, stableInteractionValue(value[itemKey], itemKey)])
      .filter(([, itemValue]) => itemValue !== undefined)
  );
}

function eventItem(event, retentionDays) {
  const scope = identityScopeFromInput(event);
  return {
    pk: s(`EVENT#${event.id}`),
    sk: s('EVENT'),
    entity_type: s('event'),
    id: s(event.id),
    received_at: s(event.received_at || ''),
    session_id: s(event.session_id || ''),
    event_type: s(event.event_type || ''),
    tenant_id: s(scope.tenant_id || ''),
    account_id: s(scope.account_id || ''),
    user_id: s(scope.user_id || ''),
    scoped: n(scope.scoped ? 1 : 0),
    event_json: json(event),
    ...ttlAttribute(event.received_at, retentionDays)
  };
}

function eventScopeIndexItem(event, retentionDays) {
  const scope = identityScopeFromInput(event);
  const scopeKey = scopeIndexKey(scope);
  if (!scopeKey) return null;
  return {
    pk: s(`EVENTS#${scopeKey}`),
    sk: s(`EVENT#${event.received_at || ''}#${event.id}`),
    entity_type: s('event_scope_index'),
    id: s(event.id),
    received_at: s(event.received_at || ''),
    session_id: s(event.session_id || ''),
    event_type: s(event.event_type || ''),
    tenant_id: s(scope.tenant_id || ''),
    account_id: s(scope.account_id || ''),
    user_id: s(scope.user_id || ''),
    scoped: n(1),
    event_json: json(event),
    ...ttlAttribute(event.received_at, retentionDays)
  };
}

function conversationItems(turn, retentionDays) {
  return [conversationItem(turn, { retentionDays })];
}

function conversationItem(turn, { retentionDays } = {}) {
  const scope = identityScopeFromInput(turn);
  const scopeKey = scopeIndexKey(scope);
  return {
    pk: s(scopeKey
      ? `CONV#${turn.conversation_id}#${scopeKey}`
      : `CONV#${turn.conversation_id}`),
    sk: s(`TURN#${turn.received_at}#${turn.id}`),
    entity_type: s('conversation_turn'),
    id: s(turn.id),
    conversation_id: s(turn.conversation_id),
    session_id: s(turn.session_id || ''),
    request_id: s(turn.request_id || ''),
    received_at: s(turn.received_at),
    tenant_id: s(scope.tenant_id || ''),
    account_id: s(scope.account_id || ''),
    user_id: s(scope.user_id || ''),
    scoped: n(scope.scoped ? 1 : 0),
    intent: s(turn.intent || ''),
    turn_json: json(turn),
    ...ttlAttribute(turn.received_at, retentionDays)
  };
}

function conversationScopeIndexItem(turn, retentionDays) {
  const scope = identityScopeFromInput(turn);
  const scopeKey = scopeIndexKey(scope);
  if (!scopeKey) return null;
  return {
    pk: s(`CONVS#${scopeKey}`),
    sk: s(`TURN#${turn.received_at}#${turn.id}`),
    entity_type: s('conversation_turn_scope_index'),
    id: s(turn.id),
    conversation_id: s(turn.conversation_id),
    session_id: s(turn.session_id || ''),
    request_id: s(turn.request_id || ''),
    received_at: s(turn.received_at),
    tenant_id: s(scope.tenant_id || ''),
    account_id: s(scope.account_id || ''),
    user_id: s(scope.user_id || ''),
    scoped: n(1),
    intent: s(turn.intent || ''),
    turn_json: json(turn),
    ...ttlAttribute(turn.received_at, retentionDays)
  };
}

function ttlAttribute(timestamp, retentionDays) {
  const days = Number(retentionDays);
  if (!Number.isInteger(days) || days < 1 || days > 36_500) return {};
  return { expires_at: n(ttlEpochSeconds(timestamp, days)) };
}

function ttlEpochSeconds(timestamp, retentionDays) {
  const timestampMs = typeof timestamp === 'number'
    ? timestamp * 1000
    : Date.parse(String(timestamp || ''));
  const baseSeconds = Number.isFinite(timestampMs)
    ? Math.floor(timestampMs / 1000)
    : Math.floor(Date.now() / 1000);
  return baseSeconds + Number(retentionDays) * 86_400;
}

function sanitizeRunPatch(patch) {
  const safe = { ...patch };
  if ('result' in safe) safe.result = sanitizeRuntimeValue(safe.result, 6);
  if ('error' in safe) safe.error = sanitizeRuntimeValue(safe.error, 4);
  return safe;
}

function sanitizeRuntimeValue(value, depth) {
  if (depth <= 0) return '[truncated]';
  if (value === null || value === undefined) return value ?? null;
  if (Array.isArray(value)) return value.slice(0, 50).map(item => sanitizeRuntimeValue(item, depth - 1));
  if (typeof value === 'object') {
    const output = {};
    for (const [key, child] of Object.entries(value).slice(0, 120)) {
      const safeKey = sanitizeRuntimeString(key, 120);
      output[safeKey] = SENSITIVE_KEY_RE.test(safeKey) ? '[redacted]' : sanitizeRuntimeValue(child, depth - 1);
    }
    return output;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return String(value);
  if (typeof value === 'function' || typeof value === 'symbol') return '[unsupported]';
  return sanitizePageContextText(value, 1_000);
}

function normalizeConversationTurn(input = {}) {
  const rawInput = input.input || {};
  const answer = input.answer || {};
  const now = new Date().toISOString();
  const requestId = sanitizeRuntimeString(answer.request_id || rawInput.request_id || rawInput.requestId || crypto.randomUUID(), 120);
  const conversation = rawInput.conversation || {};
  const sessionId = sanitizeRuntimeString(firstNonEmptyString(
    rawInput.session_id,
    rawInput.sessionId,
    conversation.session_id,
    conversation.sessionId
  ), 160);
  const explicitConversationId = sanitizeRuntimeString(firstNonEmptyString(
    rawInput.conversation_id,
    rawInput.conversationId,
    conversation.conversation_id,
    conversation.conversationId,
    conversation.id
  ), 180);
  const fallbackConversationId = isRouteSafeConversationId(sessionId)
    ? sessionId
    : isRouteSafeConversationId(requestId)
      ? requestId
      : crypto.randomUUID();
  const conversationId = explicitConversationId || fallbackConversationId;
  const identityScope = identityScopeFromInput(rawInput);
  const modelTool = latestModelTool(answer);
  const evidence = collectEvidence(answer);
  const ioSummary = compactRunIoSummary(answer.run_context || {});

  return {
    schema_version: 'assistant.conversation_turn.v1',
    id: input.id || `turn_${crypto.randomUUID()}`,
    conversation_id: conversationId,
    session_id: sessionId,
    request_id: requestId,
    received_at: input.received_at || now,
    endpoint: sanitizeRuntimeString(input.endpoint || '/v1/assistant/query', 120),
    caller: sanitizeRuntimeString(rawInput.caller || '', 100),
    identity_scope: identityScope,
    page_context: sanitizePageContext(rawInput.page_context || rawInput.pageContext || {}),
    question: sanitizePageContextText(firstNonEmptyString(
      rawInput.message,
      rawInput.question,
      rawInput.quick_question
    ), 4_000),
    answer: sanitizePageContextText(answer.reply || '', 4_000),
    intent: sanitizeRuntimeString(answer.intent || '', 120),
    mode: sanitizeRuntimeString(answer.mode || 'answer', 80),
    fallback: Boolean(modelTool?.fallback),
    model: {
      tool: sanitizeRuntimeString(modelTool?.tool || '', 120),
      status: sanitizeRuntimeString(modelTool?.status || '', 80),
      model: sanitizeRuntimeString(modelTool?.model || '', 120),
      latency_ms: Number.isFinite(Number(modelTool?.latency_ms)) ? Number(modelTool.latency_ms) : null
    },
    ...(ioSummary ? { io_summary: ioSummary } : {}),
    answer_source: sanitizeRuntimeString(answer.source || '', 180),
    knowledge: evidence.slice(0, 8).map(item => ({
      id: sanitizeRuntimeString(item.id || '', 160),
      ...(item.document_id
        ? { document_id: sanitizeRuntimeString(item.document_id, 300) }
        : {}),
      ...(item.mount_id
        ? { mount_id: sanitizeRuntimeString(item.mount_id, 120) }
        : {}),
      ...(item.canonical_id
        ? { canonical_id: sanitizeRuntimeString(item.canonical_id, 300) }
        : {}),
      source: sanitizeRuntimeString(item.source || '', 160),
      title: sanitizeRuntimeString(item.title || '', 200),
      url: sanitizeRuntimeString(item.url || '', 500),
      visibility: 'customer'
    }))
  };
}

function publicConversationTurn(turn = {}) {
  return {
    schema_version: turn.schema_version || 'assistant.conversation_turn.v1',
    id: turn.id || '',
    conversation_id: turn.conversation_id || '',
    session_id: turn.session_id || '',
    request_id: turn.request_id || '',
    received_at: turn.received_at || '',
    caller: turn.caller || '',
    identity_scope: turn.identity_scope || {},
    page_context: turn.page_context || {},
    question: turn.question || '',
    answer: turn.answer || '',
    intent: turn.intent || '',
    mode: turn.mode || 'answer',
    fallback: Boolean(turn.fallback),
    model: turn.model || {},
    answer_source: turn.answer_source || '',
    knowledge: Array.isArray(turn.knowledge) ? turn.knowledge : []
  };
}

function conversationTurnSummary(turn = {}) {
  return {
    id: turn.id || '',
    conversation_id: turn.conversation_id || '',
    session_id: turn.session_id || '',
    request_id: turn.request_id || '',
    received_at: turn.received_at || '',
    intent: turn.intent || '',
    mode: turn.mode || 'answer',
    fallback: Boolean(turn.fallback),
    question: summarizeText(turn.question, 180),
    answer_preview: summarizeText(turn.answer, 220),
    page: {
      title: turn.page_context?.title || '',
      product_area: turn.page_context?.product_area || '',
      visible_section: turn.page_context?.visible_section || ''
    },
    model: {
      status: turn.model?.status || '',
      model: turn.model?.model || '',
      latency_ms: turn.model?.latency_ms ?? null
    },
    knowledge_count: Number.isFinite(Number(turn.knowledge_count))
      ? Number(turn.knowledge_count)
      : Array.isArray(turn.knowledge) ? turn.knowledge.length : 0
  };
}

function groupConversationTurns(turns = []) {
  const grouped = new Map();
  for (const turn of Array.isArray(turns) ? turns : []) {
    const conversationId = sanitizeRuntimeString(turn?.conversation_id || '', 180);
    if (!conversationId) continue;
    if (!grouped.has(conversationId)) grouped.set(conversationId, []);
    grouped.get(conversationId).push(turn);
  }
  return [...grouped.values()];
}

function conversationHistorySummary(turns = []) {
  const ordered = [...turns].sort((a, b) => {
    const timeOrder = String(a.received_at || '')
      .localeCompare(String(b.received_at || ''));
    return timeOrder || String(a.id || '').localeCompare(String(b.id || ''));
  });
  const first = ordered[0] || {};
  const latest = ordered.at(-1) || first;
  const title = sanitizePageContextText(summarizeText(
    latest.question || latest.answer || latest.conversation_id || '',
    180
  ), 180);
  const summary = sanitizePageContextText(summarizeText(
    latest.answer || latest.question || title,
    220
  ), 220);

  return {
    ...conversationTurnSummary(latest),
    conversation_id: latest.conversation_id || first.conversation_id || '',
    created_at: first.received_at || latest.received_at || '',
    updated_at: latest.received_at || first.received_at || '',
    turn_count: ordered.length,
    title,
    summary,
    question: title,
    answer_preview: summary
  };
}

function compareConversationHistory(left = {}, right = {}) {
  return String(right.updated_at || '').localeCompare(String(left.updated_at || ''))
    || String(right.id || '').localeCompare(String(left.id || ''))
    || String(right.conversation_id || '').localeCompare(String(left.conversation_id || ''));
}

function conversationPageStart(conversations = [], cursor = null) {
  if (!cursor) return 0;
  const index = conversations.findIndex(
    conversation => compareConversationHistory(conversation, cursor) > 0
  );
  return index === -1 ? conversations.length : index;
}

function encodeConversationCursor(conversation = {}) {
  const updatedAt = sanitizeRuntimeString(conversation.updated_at || '', 80);
  const turnId = sanitizeRuntimeString(conversation.id || '', 180);
  if (!updatedAt || !turnId) return null;
  return Buffer.from(JSON.stringify({
    v: 3,
    sort_key: `TURN#${updatedAt}#${turnId}`,
    conversation_id: sanitizeRuntimeString(conversation.conversation_id || '', 180),
    list_sort_key: sanitizeRuntimeString(conversation.list_sort_key || '', 600)
  })).toString('base64url');
}

function decodeConversationCursor(value = '') {
  const cursor = String(value || '').trim();
  if (!cursor) return null;
  if (cursor.length > 1024 || !/^[a-z0-9_-]+$/i.test(cursor)) {
    throw dynamoStoreError('invalid_conversation_cursor', 400);
  }
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    const sortKey = sanitizeRuntimeString(parsed?.sort_key || '', 300);
    const conversationId = sanitizeRuntimeString(parsed?.conversation_id || '', 180);
    const listSortKey = sanitizeRuntimeString(parsed?.list_sort_key || '', 600);
    const lastSeparator = sortKey.lastIndexOf('#');
    const updatedAt = sortKey.slice(5, lastSeparator);
    const turnId = sortKey.slice(lastSeparator + 1);
    if (
      ![2, 3].includes(parsed?.v)
      || !/^TURN#\S+#\S+$/u.test(sortKey)
      || !updatedAt
      || !turnId
      || (parsed?.v === 3 && (
        !conversationId
        || !listSortKey.startsWith(`CONV#${sortKey}#`)
      ))
    ) {
      throw new Error('invalid_conversation_cursor');
    }
    return {
      sort_key: sortKey,
      updated_at: updatedAt,
      id: turnId,
      ...(conversationId ? { conversation_id: conversationId } : {}),
      ...(listSortKey ? { list_sort_key: listSortKey } : {})
    };
  } catch {
    throw dynamoStoreError('invalid_conversation_cursor', 400);
  }
}

function sanitizePageContext(pageContext = {}) {
  return {
    title: sanitizePageContextText(pageContext.title || pageContext.name || '', 120),
    product_area: sanitizePageContextText(pageContext.product_area || pageContext.area || '', 80),
    entity_type: sanitizePageContextText(pageContext.entity_type || '', 80),
    entity_id: sanitizePageContextText(pageContext.entity_id || pageContext.account_id || pageContext.customer_id || '', 120),
    visible_section: sanitizePageContextText(pageContext.visible_section || pageContext.section || '', 120),
    scroll_percent: clampNumber(pageContext.scroll_percent ?? pageContext.scrollPercent, 0, 100, 0),
    safe_metadata: sanitizeRuntimeValue(pageContext.safe_metadata || pageContext.safeMetadata || {}, 2)
  };
}

function latestModelTool(answer = {}) {
  const tools = Array.isArray(answer.tool_results) ? answer.tool_results : [];
  return [...tools].reverse().find(item => String(item?.tool || '').startsWith('llm.')) || null;
}

function collectEvidence(answer = {}) {
  return [
    ...(Array.isArray(answer.evidence) ? answer.evidence : []),
    ...(Array.isArray(answer.citations) ? answer.citations : []),
    ...(Array.isArray(answer.context_audit?.provenance?.knowledge) ? answer.context_audit.provenance.knowledge : [])
  ].filter(item => item && typeof item === 'object' && item.citation_allowed === true);
}

function summarizeText(value, maxLength) {
  const text = sanitizeRuntimeString(value, maxLength).replace(/\s+/g, ' ').trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}...` : text;
}

function parseOptionalBoolean(value) {
  if (value === undefined || value === null || value === '') return null;
  if (value === true || value === 'true' || value === '1') return true;
  if (value === false || value === 'false' || value === '0') return false;
  return null;
}

function scopeIndexKey(scopeValue = {}) {
  const scope = identityScopeFromInput({ identity_scope: scopeValue });
  if (!scope.scoped || !scope.tenant_id) return '';
  return [
    `t=${scope.tenant_id}`,
    scope.account_id ? `a=${scope.account_id}` : '',
    scope.user_id ? `u=${scope.user_id}` : ''
  ].filter(Boolean).join('#');
}

function exactScopeIndexKey(scopeValue = {}) {
  const scope = identityScopeFromInput({ identity_scope: scopeValue });
  if (!scope.scoped || !scope.tenant_id || !scope.account_id || !scope.user_id) return '';
  return `x=v2=${hashText(JSON.stringify([
    'conversation-exact-scope-v2',
    scope.tenant_id,
    scope.account_id,
    scope.user_id
  ]))}`;
}

function scopeIndexKeysForRequester(scopeValue = {}, { exact = false } = {}) {
  const scope = identityScopeFromInput({ identity_scope: scopeValue });
  if (!scope.scoped || !scope.tenant_id) return [];
  if (exact) {
    return scope.account_id && scope.user_id
      ? [`t=${scope.tenant_id}#a=${scope.account_id}#u=${scope.user_id}`]
      : [];
  }
  const keys = [`t=${scope.tenant_id}`];
  if (scope.account_id) keys.push(`t=${scope.tenant_id}#a=${scope.account_id}`);
  if (scope.account_id && scope.user_id) {
    keys.push(`t=${scope.tenant_id}#a=${scope.account_id}#u=${scope.user_id}`);
  }
  return [...new Set(keys)];
}

function countBy(items, mapper) {
  const counts = new Map();
  for (const item of items) {
    const key = sanitizeRuntimeString(mapper(item) || 'unknown', 240) || 'unknown';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

function topEntries(counts) {
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

function normalizeQuestionKey(value) {
  return sanitizeRuntimeString(value, 240).replace(/\s+/g, ' ').trim().toLowerCase() || 'unknown';
}

function sanitizeRuntimeString(value, maxLength) {
  return sanitizeContextText(value, maxLength);
}

function scopedIdempotencyKey(input = {}, idempotencyKey = '') {
  const key = sanitizeRuntimeString(idempotencyKey, 300);
  if (!key) return '';
  const scope = identityScopeFromInput(input);
  return hashText(JSON.stringify([
    'run-idempotency-v2',
    key,
    sanitizeRuntimeString(input.caller || '', 120),
    scope.scoped ? 'scoped' : 'unscoped',
    scope.tenant_id,
    scope.account_id,
    scope.user_id
  ]));
}

function legacyScopedIdempotencyKey(input = {}, idempotencyKey = '') {
  const key = sanitizeRuntimeString(idempotencyKey, 300);
  if (!key) return '';
  const scope = identityScopeFromInput(input);
  return hashText([
    key,
    sanitizeRuntimeString(input.caller || '', 120),
    scope.scoped ? 'scoped' : 'unscoped',
    scope.tenant_id,
    scope.account_id,
    scope.user_id
  ].join('|'));
}

function interactionReceiptKey(conversation = {}, turn = {}) {
  const components = interactionReceiptKeyComponents(conversation, turn);
  if (!components) return '';
  if (components.some(component => component.includes('|'))) {
    return hashText(JSON.stringify(['interaction-receipt-v2', ...components]));
  }
  return hashText(components.join('|'));
}

function legacyInteractionReceiptKey(conversation = {}, turn = {}) {
  const components = interactionReceiptKeyComponents(conversation, turn);
  return components ? hashText(components.join('|')) : '';
}

function interactionReceiptKeyComponents(conversation = {}, turn = {}) {
  const rawInput = conversation.input || {};
  const replayKey = sanitizeRuntimeString(
    rawInput.idempotency_key
      || rawInput.idempotencyKey
      || rawInput.request_id
      || rawInput.requestId,
    300
  );
  if (!replayKey) return null;
  const scope = identityScopeFromInput(rawInput);
  return [
    replayKey,
    interactionEndpointDomain(sanitizeRuntimeString(conversation.endpoint || turn.endpoint || '', 120)),
    scope.scoped ? 'scoped' : 'unscoped',
    scope.tenant_id,
    scope.account_id,
    scope.user_id
  ];
}

async function interactionReservationFromReceipt({
  state,
  existing,
  requestHash,
  endpoint,
  requestInput
} = {}) {
  if (!existing || textAttr(existing.request_hash) !== requestHash) {
    throw dynamoStoreError('dynamodb_interaction_duplicate', 409);
  }
  const status = textAttr(existing.status);
  if (status === 'processing') {
    return {
      ok: true,
      in_progress: true,
      status
    };
  }
  const response = safeParseJsonAttr(existing.public_response_json);
  if (['completed', 'degraded', 'failed'].includes(status) && response) {
    await repairConversationListMarkerFromReceipt({
      state,
      endpoint,
      requestInput,
      existing,
      response
    });
    return {
      ok: true,
      replay: true,
      status,
      http_status: Math.max(100, Number(existing.http_status?.N) || 200),
      response
    };
  }
  throw dynamoStoreError('dynamodb_interaction_duplicate', 409);
}

function isInteractionReplay(error) {
  const name = String(error?.name || error?.code || '').trim();
  if (name === 'ConditionalCheckFailedException') return true;
  if (name !== 'TransactionCanceledException') return false;
  const reasons = Array.isArray(error?.CancellationReasons)
    ? error.CancellationReasons
    : Array.isArray(error?.cancellationReasons)
      ? error.cancellationReasons
      : [];
  return reasons.some(reason => (
    String(reason?.Code || reason?.code || '').trim() === 'ConditionalCheckFailed'
  ));
}

function hashText(value) {
  return crypto.createHash('sha256').update(String(value || '')).digest('hex');
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

function s(value) {
  return { S: String(value ?? '') };
}

function n(value) {
  return { N: String(Number(value) || 0) };
}

function json(value) {
  return { S: JSON.stringify(value) };
}

function textAttr(value) {
  return String(value?.S || '');
}

function parseJsonAttr(value) {
  if (!value?.S) return null;
  return JSON.parse(value.S);
}

function safeParseJsonAttr(value) {
  try {
    return parseJsonAttr(value);
  } catch {
    return null;
  }
}
