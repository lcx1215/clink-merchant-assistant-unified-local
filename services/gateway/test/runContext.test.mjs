import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceRunContext,
  auditRunIoLoop,
  assertRunIoBudget,
  createRunContext,
  queryRunIoOperations,
  recordRunIo,
  recordRunIoDetail
} from '../src/agent/runContext.mjs';
import { loadConfig } from '../src/config.mjs';

test('RunContext advances through the fixed state sequence and stays frozen', () => {
  const received = createRunContext({
    requestId: 'req-run-context',
    now: () => 100
  });
  const authorized = advanceRunContext(received, 'authorized', {
    now: () => 125
  });

  assert.equal(received.schema_version, 'assistant.run_context.v1');
  assert.equal(received.state, 'received');
  assert.equal(received.step, 1);
  assert.equal(authorized.state, 'authorized');
  assert.equal(authorized.step, 2);
  assert.equal(authorized.previous_state, 'received');
  assert.equal(Object.isFrozen(received), true);
  assert.equal(Object.isFrozen(received.io), true);
  assert.equal(Object.isFrozen(authorized), true);
});

test('RunContext replaces unsafe caller correlation IDs before logging', () => {
  const context = createRunContext({ requestId: 'alice.customer@example.com' });
  assert.doesNotMatch(context.request_id, /alice\.customer@example\.com/u);
  assert.match(context.request_id, /^[a-z0-9][a-z0-9._:-]{0,119}$/iu);
});

test('RunContext rejects skipped, repeated, and reverse transitions', () => {
  const received = createRunContext({ requestId: 'req-invalid-transition' });
  const authorized = advanceRunContext(received, 'authorized');

  assert.throws(
    () => advanceRunContext(received, 'reserved'),
    /run_context_invalid_transition:received:reserved/
  );
  assert.throws(
    () => advanceRunContext(authorized, 'authorized'),
    /run_context_invalid_transition:authorized:authorized/
  );
  assert.throws(
    () => advanceRunContext(authorized, 'received'),
    /run_context_invalid_transition:authorized:received/
  );
});

test('RunContext records bounded I/O and reports budget violations', () => {
  let context = createRunContext({ requestId: 'req-io-budget' });
  context = recordRunIo(context, 'conversation_reads');
  context = recordRunIo(context, 'knowledge_reads');
  context = recordRunIo(context, 'model_calls');
  context = recordRunIo(context, 'completion_writes');

  assert.deepEqual(assertRunIoBudget(context), {
    ok: true,
    violations: []
  });

  context = recordRunIo(context, 'model_calls');
  context = recordRunIo(context, 'model_calls');
  assert.deepEqual(assertRunIoBudget(context), {
    ok: true,
    violations: []
  });

  context = recordRunIo(context, 'model_calls');
  context = recordRunIo(context, 'model_calls');
  assert.deepEqual(assertRunIoBudget(context), {
    ok: true,
    violations: []
  });

  context = recordRunIo(context, 'model_calls');
  assert.deepEqual(assertRunIoBudget(context), {
    ok: true,
    violations: []
  });

  context = recordRunIo(context, 'model_calls');
  assert.deepEqual(assertRunIoBudget(context), {
    ok: true,
    violations: []
  });

  context = recordRunIo(context, 'model_calls');
  assert.deepEqual(assertRunIoBudget(context), {
    ok: false,
    violations: [{
      key: 'model_calls',
      actual: 8,
      limit: 7
    }]
  });
  assert.throws(
    () => assertRunIoBudget(context, { strict: true }),
    /run_context_io_budget_exceeded:model_calls/
  );

  let toolContext = createRunContext({ requestId: 'req-tool-io-budget' });
  for (let index = 0; index < 8; index += 1) {
    toolContext = recordRunIo(toolContext, 'knowledge_tool_calls');
  }
  assert.equal(assertRunIoBudget(toolContext).ok, true);
  toolContext = recordRunIo(toolContext, 'knowledge_tool_calls');
  assert.deepEqual(assertRunIoBudget(toolContext).violations, [{
    key: 'knowledge_tool_calls',
    actual: 9,
    limit: 8
  }]);
});

test('RunContext rejects unknown I/O counters and reentry increments', () => {
  const context = createRunContext({ requestId: 'req-io-counter' });

  assert.throws(
    () => recordRunIo(context, 'hidden_network_calls'),
    /run_context_unknown_io:hidden_network_calls/
  );
  assert.throws(
    () => recordRunIo(context, 'orchestrator_reentries'),
    /run_context_reentry_forbidden/
  );
});

test('workflow enhancement flags stay disabled by default and parse explicit enables', () => {
  const defaults = loadConfig({});
  assert.deepEqual(defaults.workflowEnhancements, {
    ioDetailEnabled: false,
    requestAbortEnabled: false,
    sseBackpressureEnabled: false,
    sseReplyChunkChars: 4,
    sseReplyChunkDelayMs: 70,
    sseReplyMaxDelayMs: 2800,
    eventLoopMetricsEnabled: false
  });

  const enabled = loadConfig({
    RUN_CONTEXT_IO_DETAIL_ENABLED: 'true',
    REQUEST_ABORT_PROPAGATION_ENABLED: '1',
    SSE_BACKPRESSURE_ENABLED: 'yes',
    SSE_REPLY_CHUNK_CHARS: '12',
    SSE_REPLY_CHUNK_DELAY_MS: '9',
    SSE_REPLY_MAX_DELAY_MS: '300',
    EVENT_LOOP_METRICS_ENABLED: 'on'
  });
  assert.deepEqual(enabled.workflowEnhancements, {
    ioDetailEnabled: true,
    requestAbortEnabled: true,
    sseBackpressureEnabled: true,
    sseReplyChunkChars: 12,
    sseReplyChunkDelayMs: 9,
    sseReplyMaxDelayMs: 300,
    eventLoopMetricsEnabled: true
  });
});

test('RunContext records optional sanitized I/O detail without changing legacy counters', () => {
  const legacy = createRunContext({
    requestId: 'req-io-detail-disabled'
  });
  assert.equal('io_detail' in legacy, false);

  let context = createRunContext({
    requestId: 'req-io-detail-enabled',
    ioDetailEnabled: true
  });
  const originalIo = context.io;
  context = recordRunIoDetail(context, 'gateway_auth', {
    status: 'ok',
    attempts: 1,
    latencyMs: 12.6,
    reason: 'Bearer secret-value'
  });
  context = recordRunIoDetail(context, 'model_generate', {
    status: 'cancelled',
    attempts: 1,
    latencyMs: 21,
    queueMs: 4,
    reason: 'client disconnected with token=private-value'
  });
  context = recordRunIoDetail(context, 'interaction_release', {
    status: 'ok',
    attempts: 1,
    latencyMs: 3
  });

  assert.deepEqual(context.io, originalIo);
  assert.deepEqual(context.io_detail, {
    schema_version: 'assistant.run_io_detail.v1',
    operations: {
      gateway_auth: {
        status: 'ok',
        attempts: 1,
        latency_ms: 13,
        reason: 'sensitive_reason_redacted'
      },
      model_generate: {
        status: 'cancelled',
        attempts: 1,
        latency_ms: 21,
        queue_ms: 4,
        reason: 'sensitive_reason_redacted'
      },
      interaction_release: {
        status: 'ok',
        attempts: 1,
        latency_ms: 3
      }
    }
  });
  assert.equal(Object.isFrozen(context.io_detail), true);
  assert.equal(Object.isFrozen(context.io_detail.operations), true);
  assert.equal(Object.isFrozen(context.io_detail.operations.gateway_auth), true);
});

test('RunContext rejects unknown operations and invalid detail statuses', () => {
  const context = createRunContext({
    requestId: 'req-invalid-io-detail',
    ioDetailEnabled: true
  });

  assert.throws(
    () => recordRunIoDetail(context, 'hidden_network_call', { status: 'ok' }),
    /run_context_unknown_io_operation:hidden_network_call/
  );
  assert.throws(
    () => recordRunIoDetail(context, 'gateway_auth', { status: 'running' }),
    /run_context_invalid_io_status:running/
  );
});

test('RunContext I/O audit accepts one complete healthy query loop', () => {
  const io = {
    conversation_reads: 1,
    knowledge_reads: 1,
    model_calls: 1,
    knowledge_tool_calls: 0,
    completion_writes: 1,
    orchestrator_reentries: 0,
    interaction_reservations: 1,
    tool_reads: 2,
    replay_reads: 0
  };
  const states = [
    'received',
    'authorized',
    'reserved',
    'classified',
    'grounded',
    'generated',
    'validated',
    'completed'
  ];
  const stepLogs = states.map((state, index) => ({
    event: 'assistant_run_step',
    step: index + 1,
    state,
    status: 'ok',
    state_started_at_ms: index * 10,
    io
  }));
  const ioLogs = queryRunIoOperations().map(operation => ({
    event: 'assistant_run_io',
    operation,
    status: operation === 'conversation_read' ? 'skipped' : 'ok',
    latency_ms: 4
  }));

  assert.deepEqual(auditRunIoLoop({
    answer: {
      model_status: {
        degraded: false
      }
    },
    ioLogs,
    now: () => 100,
    requiredOperations: queryRunIoOperations(),
    slowOperationMs: 100,
    stallThresholdMs: 100,
    stepLogs
  }), {
    schema_version: 'assistant.run_io_audit.v1',
    status: 'pass',
    issues: [],
    observed: {
      operations: queryRunIoOperations(),
      steps: [1, 2, 3, 4, 5, 6, 7, 8]
    }
  });
});

test('RunContext I/O audit detects a stalled step, failed ports, budget overflow, and degraded fallback', () => {
  const stepLogs = [
    ['received', 1],
    ['authorized', 2],
    ['reserved', 3],
    ['classified', 4]
  ].map(([state, step]) => ({
    event: 'assistant_run_step',
    step,
    state,
    status: step === 4 ? 'failed' : 'ok',
    state_started_at_ms: step === 4 ? 100 : step * 10,
    io: {
      model_calls: 8
    }
  }));
  const report = auditRunIoLoop({
    answer: {
      model_status: {
        degraded: true,
        reason: 'provider_error'
      }
    },
    ioLogs: [
      {
        event: 'assistant_run_io',
        operation: 'model_generate',
        status: 'error',
        latency_ms: 1_500
      },
      {
        event: 'assistant_run_io',
        operation: 'interaction_commit',
        status: 'cancelled',
        latency_ms: 5
      }
    ],
    now: () => 1_000,
    requiredOperations: [
      'model_generate',
      'interaction_commit',
      'response_write'
    ],
    slowOperationMs: 1_000,
    stallThresholdMs: 500,
    stepLogs
  });

  assert.equal(report.status, 'fail');
  assert.deepEqual(
    report.issues.map(issue => issue.code),
    [
      'run_step_sequence_mismatch',
      'run_step_failed',
      'run_step_stalled',
      'run_io_missing',
      'run_io_failed',
      'run_io_slow',
      'run_io_failed',
      'run_io_budget_exceeded',
      'model_degraded'
    ]
  );
  assert.deepEqual(
    report.issues
      .filter(issue => issue.code === 'run_io_failed')
      .map(issue => [issue.operation, issue.status]),
    [
      ['model_generate', 'error'],
      ['interaction_commit', 'cancelled']
    ]
  );
});

test('RunContext I/O audit treats answer-boundary replacement as a failed answer', () => {
  const report = auditRunIoLoop({
    answer: {
      model_status: {
        degraded: true,
        reason: 'answer_boundary_replaced'
      },
      tool_results: [
        {
          tool: 'model.answerBoundary',
          status: 'replaced_internal_terms'
        }
      ]
    },
    ioLogs: [
      {
        event: 'assistant_run_io',
        operation: 'answer_boundary',
        status: 'error',
        latency_ms: 0,
        reason: 'customer_visible_internal_terms'
      }
    ],
    requiredOperations: ['answer_boundary'],
    stepLogs: []
  });

  assert.equal(report.status, 'fail');
  assert.deepEqual(report.issues.map((issue) => issue.code), [
    'run_step_sequence_mismatch',
    'run_io_failed',
    'answer_boundary_replaced',
    'model_degraded'
  ]);
});
