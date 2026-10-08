import { safeCorrelationId } from '../shared/strings.mjs';

const RUN_STATES = Object.freeze([
  'received',
  'authorized',
  'reserved',
  'classified',
  'grounded',
  'generated',
  'validated',
  'completed'
]);

const IO_BUDGET = Object.freeze({
  conversation_reads: 1,
  knowledge_reads: 1,
  model_calls: 7,
  knowledge_tool_calls: 8,
  completion_writes: 1,
  orchestrator_reentries: 0,
  interaction_reservations: 1,
  tool_reads: 2,
  replay_reads: 1
});

const IO_OPERATIONS = new Set([
  'gateway_auth',
  'request_readiness',
  'interaction_reservation',
  'interaction_release',
  'conversation_read',
  'knowledge_read',
  'business_context_read',
  'support_validation',
  'model_generate',
  'answer_boundary',
  'interaction_commit',
  'response_write'
]);

const QUERY_IO_OPERATIONS = Object.freeze([
  'gateway_auth',
  'request_readiness',
  'interaction_reservation',
  'conversation_read',
  'knowledge_read',
  'business_context_read',
  'support_validation',
  'model_generate',
  'answer_boundary',
  'interaction_commit',
  'response_write'
]);

const IO_STATUSES = new Set(['ok', 'error', 'cancelled', 'skipped']);
const SENSITIVE_REASON_RE = /(authorization|bearer|secret|token|password|cookie|api[_-]?key|credential|otp)/iu;

export function createRunContext({
  requestId = '',
  ioDetailEnabled = false,
  now = Date.now
} = {}) {
  const timestamp = finiteTime(now());
  return freezeRunContext({
    schema_version: 'assistant.run_context.v1',
    request_id: safeCorrelationId(requestId),
    state: RUN_STATES[0],
    previous_state: null,
    step: 1,
    started_at_ms: timestamp,
    state_started_at_ms: timestamp,
    io: emptyIoCounters(),
    ...(ioDetailEnabled ? { io_detail: emptyIoDetail() } : {})
  });
}

export function advanceRunContext(context, nextState, {
  now = Date.now,
  io
} = {}) {
  const currentIndex = RUN_STATES.indexOf(context?.state);
  const nextIndex = RUN_STATES.indexOf(String(nextState || ''));
  if (currentIndex < 0 || nextIndex !== currentIndex + 1) {
    throw runContextError(
      `run_context_invalid_transition:${context?.state || 'missing'}:${nextState || 'missing'}`
    );
  }

  return freezeRunContext({
    ...context,
    state: RUN_STATES[nextIndex],
    previous_state: context.state,
    step: nextIndex + 1,
    previous_state_latency_ms: Math.max(0, finiteTime(now()) - Number(context.state_started_at_ms || 0)),
    state_started_at_ms: finiteTime(now()),
    io: normalizeIoCounters(io || context.io)
  });
}

export function recordRunIo(context, key, amount = 1) {
  const normalizedKey = String(key || '');
  if (!(normalizedKey in IO_BUDGET)) {
    throw runContextError(`run_context_unknown_io:${normalizedKey || 'missing'}`);
  }
  const increment = Number(amount);
  if (!Number.isFinite(increment) || increment <= 0) {
    throw runContextError(`run_context_invalid_io_increment:${normalizedKey}`);
  }
  if (normalizedKey === 'orchestrator_reentries') {
    throw runContextError('run_context_reentry_forbidden');
  }

  return freezeRunContext({
    ...context,
    io: {
      ...context.io,
      [normalizedKey]: Number(context.io?.[normalizedKey] || 0) + increment
    }
  });
}

export function recordRunIoDetail(context, operation, detail = {}) {
  if (!context?.io_detail) return context;
  const normalizedOperation = String(operation || '');
  if (!IO_OPERATIONS.has(normalizedOperation)) {
    throw runContextError(`run_context_unknown_io_operation:${normalizedOperation || 'missing'}`);
  }
  const status = String(detail.status || '');
  if (!IO_STATUSES.has(status)) {
    throw runContextError(`run_context_invalid_io_status:${status || 'missing'}`);
  }
  const operationDetail = {
    status,
    attempts: nonNegativeInteger(detail.attempts, 1),
    latency_ms: nonNegativeInteger(detail.latencyMs ?? detail.latency_ms, 0),
    ...(detail.queueMs != null || detail.queue_ms != null
      ? { queue_ms: nonNegativeInteger(detail.queueMs ?? detail.queue_ms, 0) }
      : {}),
    ...(detail.reason ? { reason: safeIoReason(detail.reason) } : {})
  };

  return freezeRunContext({
    ...context,
    io_detail: {
      ...context.io_detail,
      operations: {
        ...context.io_detail.operations,
        [normalizedOperation]: operationDetail
      }
    }
  });
}

export function assertRunIoBudget(context, { strict = false } = {}) {
  const violations = Object.entries(IO_BUDGET)
    .filter(([key, limit]) => Number(context?.io?.[key] || 0) > limit)
    .map(([key, limit]) => ({
      key,
      actual: Number(context.io[key] || 0),
      limit
    }));

  if (strict && violations.length > 0) {
    throw runContextError(`run_context_io_budget_exceeded:${violations.map(item => item.key).join(',')}`);
  }
  return {
    ok: violations.length === 0,
    violations
  };
}

export function logRunContextStep(context, {
  status = 'ok',
  latencyMs,
  logger = console.log
} = {}) {
  const value = {
    event: 'assistant_run_step',
    request_id: String(context?.request_id || ''),
    step: Number(context?.step || 0),
    state: String(context?.state || ''),
    status: safeLogValue(status),
    started_at_ms: nonNegativeInteger(context?.started_at_ms, 0),
    state_started_at_ms: nonNegativeInteger(context?.state_started_at_ms, 0),
    latency_ms: Number.isFinite(Number(latencyMs))
      ? Math.max(0, Math.round(Number(latencyMs)))
      : Math.max(0, Number(context?.previous_state_latency_ms || 0)),
    io: normalizeIoCounters(context?.io)
  };
  logger(JSON.stringify(value));
  return value;
}

export function runIoBudget() {
  return { ...IO_BUDGET };
}

export function queryRunIoOperations() {
  return [...QUERY_IO_OPERATIONS];
}

export function auditRunIoLoop({
  answer = {},
  ioLogs = [],
  now = Date.now,
  requiredOperations = QUERY_IO_OPERATIONS,
  slowOperationMs = 30_000,
  stallThresholdMs = 30_000,
  stepLogs = []
} = {}) {
  const issues = [];
  const steps = (Array.isArray(stepLogs) ? stepLogs : [])
    .filter(entry => Number.isInteger(Number(entry?.step)));
  const actualSequence = steps.map(entry => ({
    step: Number(entry.step),
    state: String(entry.state || '')
  }));
  const expectedSequence = RUN_STATES.map((state, index) => ({
    step: index + 1,
    state
  }));
  if (
    actualSequence.length !== expectedSequence.length
    || actualSequence.some((entry, index) => (
      entry.step !== expectedSequence[index]?.step
      || entry.state !== expectedSequence[index]?.state
    ))
  ) {
    issues.push({
      code: 'run_step_sequence_mismatch',
      actual_steps: actualSequence.map(entry => entry.step),
      actual_states: actualSequence.map(entry => entry.state)
    });
  }
  for (const entry of steps) {
    const status = String(entry.status || 'ok');
    if (status !== 'ok') {
      issues.push({
        code: 'run_step_failed',
        state: String(entry.state || ''),
        status
      });
    }
  }

  const lastStep = steps.at(-1);
  const observedAt = finiteTime(typeof now === 'function' ? now() : now);
  const stallLimit = positiveThreshold(stallThresholdMs, 30_000);
  const stateStartedAt = Number(lastStep?.state_started_at_ms);
  if (
    Number(lastStep?.step || 0) < RUN_STATES.length
    && Number.isFinite(stateStartedAt)
    && observedAt - stateStartedAt >= stallLimit
  ) {
    issues.push({
      code: 'run_step_stalled',
      state: String(lastStep?.state || ''),
      stalled_ms: Math.max(0, observedAt - stateStartedAt),
      threshold_ms: stallLimit
    });
  }

  const operations = new Map();
  for (const entry of Array.isArray(ioLogs) ? ioLogs : []) {
    const operation = String(entry?.operation || '');
    const status = String(entry?.status || '');
    if (!IO_OPERATIONS.has(operation) || !IO_STATUSES.has(status)) continue;
    operations.set(operation, entry);
  }
  for (const operation of Array.isArray(requiredOperations) ? requiredOperations : []) {
    if (!operations.has(operation)) {
      issues.push({
        code: 'run_io_missing',
        operation: String(operation || '')
      });
    }
  }
  const slowLimit = positiveThreshold(slowOperationMs, 30_000);
  for (const [operation, entry] of operations) {
    const status = String(entry.status || '');
    if (status === 'error' || status === 'cancelled') {
      issues.push({
        code: 'run_io_failed',
        operation,
        status
      });
    }
    const latencyMs = nonNegativeInteger(entry.latency_ms, 0);
    if (latencyMs >= slowLimit) {
      issues.push({
        code: 'run_io_slow',
        operation,
        latency_ms: latencyMs,
        threshold_ms: slowLimit
      });
    }
  }

  for (const violation of assertRunIoBudget({ io: lastStep?.io }).violations) {
    issues.push({
      code: 'run_io_budget_exceeded',
      operation: violation.key,
      actual: violation.actual,
      limit: violation.limit
    });
  }
  if (
    Array.isArray(answer?.tool_results)
    && answer.tool_results.some(result => (
      result?.tool === 'model.answerBoundary'
      && result?.status === 'replaced_internal_terms'
    ))
  ) {
    issues.push({
      code: 'answer_boundary_replaced'
    });
  }
  if (
    answer?.model_status?.degraded === true
    || (Array.isArray(answer?.tool_results)
      && answer.tool_results.some(result => (
        result?.fallback === true
        && /^(?:llm|model)\./i.test(String(result?.tool || ''))
      )))
  ) {
    issues.push({
      code: 'model_degraded'
    });
  }

  return {
    schema_version: 'assistant.run_io_audit.v1',
    status: issues.length === 0 ? 'pass' : 'fail',
    issues,
    observed: {
      operations: [...operations.keys()],
      steps: actualSequence.map(entry => entry.step)
    }
  };
}

export function compactRunIoSummary(value = {}) {
  const detail = normalizeIoDetail(value.io_detail || value);
  if (!detail) return null;
  return {
    schema_version: 'assistant.run_io_summary.v1',
    operations: Object.fromEntries(
      Object.entries(detail.operations).map(([operation, operationDetail]) => [
        operation,
        { ...operationDetail }
      ])
    )
  };
}

function emptyIoCounters() {
  return Object.fromEntries(Object.keys(IO_BUDGET).map((key) => [key, 0]));
}

function normalizeIoCounters(value = {}) {
  return Object.freeze(Object.fromEntries(
    Object.keys(IO_BUDGET).map((key) => [
      key,
      Math.max(0, Number.isFinite(Number(value?.[key])) ? Number(value[key]) : 0)
    ])
  ));
}

function emptyIoDetail() {
  return {
    schema_version: 'assistant.run_io_detail.v1',
    operations: {}
  };
}

function normalizeIoDetail(value = null) {
  if (!value) return null;
  const operations = {};
  for (const [operation, detail] of Object.entries(value.operations || {})) {
    if (!IO_OPERATIONS.has(operation) || !IO_STATUSES.has(String(detail?.status || ''))) continue;
    operations[operation] = Object.freeze({
      status: String(detail.status),
      attempts: nonNegativeInteger(detail.attempts, 1),
      latency_ms: nonNegativeInteger(detail.latency_ms, 0),
      ...(detail.queue_ms != null
        ? { queue_ms: nonNegativeInteger(detail.queue_ms, 0) }
        : {}),
      ...(detail.reason ? { reason: safeIoReason(detail.reason) } : {})
    });
  }
  return Object.freeze({
    schema_version: 'assistant.run_io_detail.v1',
    operations: Object.freeze(operations)
  });
}

function freezeRunContext(value) {
  const ioDetail = normalizeIoDetail(value.io_detail);
  return Object.freeze({
    ...value,
    io: normalizeIoCounters(value.io),
    ...(ioDetail ? { io_detail: ioDetail } : {})
  });
}

function finiteTime(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : Date.now();
}

function safeLogValue(value) {
  return String(value || '')
    .replace(/[^a-zA-Z0-9_.:-]/g, '_')
    .slice(0, 80);
}

function safeIoReason(value) {
  const text = String(value || '');
  if (SENSITIVE_REASON_RE.test(text)) return 'sensitive_reason_redacted';
  return safeLogValue(text);
}

function nonNegativeInteger(value, fallback = 0) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.round(number));
}

function positiveThreshold(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0
    ? Math.round(number)
    : fallback;
}

function runContextError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}
