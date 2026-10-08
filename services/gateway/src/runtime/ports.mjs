export function createPortDescriptor({
  kind,
  name,
  version = 'local.v1',
  capabilities = [],
  status = 'ready',
  metadata = {}
}) {
  return {
    kind: String(kind || ''),
    name: String(name || ''),
    version: String(version || 'local.v1'),
    capabilities: Array.isArray(capabilities) ? capabilities.map(String) : [],
    status: String(status || 'ready'),
    metadata: sanitizeMetadata(metadata)
  };
}

export function ensureRuntimePort(port, requiredMethods = []) {
  for (const method of requiredMethods) {
    if (typeof port?.[method] !== 'function') {
      throw new TypeError(`runtime_port_missing_method:${method}`);
    }
  }
  return port;
}

export function attachPortMethods(descriptor, methods) {
  return {
    ...descriptor,
    ...methods
  };
}

export function describeRuntimePorts(ports) {
  return Object.fromEntries(
    Object.entries(ports).map(([key, port]) => [
      key,
      createPortDescriptor({
        kind: port.kind,
        name: port.name,
        version: port.version,
        capabilities: port.capabilities,
        status: port.status,
        metadata: port.metadata
      })
    ])
  );
}

export const RUNTIME_BUNDLE_REQUIRED_METHODS = Object.freeze({
  model: ['generateAnswer'],
  knowledge: ['retrieve'],
  contextCards: ['select'],
  events: ['record', 'list'],
  conversations: ['recordTurn', 'list', 'get', 'insights'],
  runs: ['configure', 'create', 'get', 'execute', 'fail'],
  interactions: ['reserve', 'record', 'release']
});

const batteryContracts = Object.freeze({
  model: ['LLM API, local model, private model service, or hosted model endpoint', 'Model swaps stay behind generateAnswer(query, context); frontend and OpenAPI do not change.'],
  knowledge: ['image-bundled JSON, full-text search, vector RAG, or enterprise knowledge API', 'Knowledge swaps stay behind retrieve(input) and return cited evidence records.'],
  tools: ['optional host-owned read-only business context', 'Business data stays optional; mutating actions require explicit policy gates and are not part of the default answer path.'],
  contextCards: ['local selector, product selector service, experiment runner, or personalization service', 'Card swaps return assistant.context_cards.v1 and never grant authorization.'],
  events: ['DynamoDB, stream, warehouse, or observability pipeline', 'Event swaps preserve event envelopes and identity-scope read rules.'],
  conversations: ['DynamoDB, warehouse, support console, or analytics pipeline', 'Conversation swaps preserve operator-only review APIs, identity-scope read rules, and safe redacted turn projections.'],
  runs: ['DynamoDB, task queue, workflow engine, or durable run store', 'Run swaps preserve run ids, idempotency, status, result, and error contracts.'],
  interactions: ['Atomic interaction persistence adapter', 'When replacing events or conversations, also replace interactions so idempotency receipts, conversation turns, and events commit to the same persistence boundary.']
});

export function ensureRuntimeBundle(ports, required = RUNTIME_BUNDLE_REQUIRED_METHODS) {
  const failures = Object.entries(required).flatMap(([slot, methods]) => {
    try {
      ensureRuntimePort(ports?.[slot], methods);
      return [];
    } catch (error) {
      return [{ slot, reason: error?.message || `runtime_port_missing:${slot}` }];
    }
  });

  if (failures.length > 0) {
    const error = new TypeError(`runtime_bundle_invalid:${failures.map((failure) => failure.slot).join(',')}`);
    error.failures = failures;
    throw error;
  }
  return ports;
}

export function describeRuntimeBundle(ports, required = RUNTIME_BUNDLE_REQUIRED_METHODS) {
  const batterySlots = Object.entries(required).map(([slot, methods]) => describeBatterySlot(slot, methods, ports?.[slot]));
  const invalidSlots = batterySlots.filter((slot) => !slot.methods_present).map((slot) => slot.slot);
  const blockedSlots = batterySlots
    .filter((slot) => slot.methods_present && slot.status !== 'ready')
    .map((slot) => slot.slot);
  const presentSlots = batterySlots.filter((slot) => slot.present).map((slot) => slot.slot);
  const status = invalidSlots.length > 0
    ? 'invalid'
    : blockedSlots.length > 0
      ? 'blocked'
      : 'ready';

  return {
    schema_version: 'assistant.runtime_bundle.v1',
    name: 'customer-support-runtime-bundle',
    version: 'bundle.v1',
    status,
    public_api: 'versioned HTTP JSON API',
    orchestrator_entrypoint: 'createOrchestrator(config, runtime)',
    runtime_descriptor_endpoint: 'not exposed over HTTP',
    capability_descriptor_endpoint: 'not exposed over HTTP',
    battery_slots: batterySlots,
    health: {
      schema_version: 'assistant.runtime_bundle_health.v1',
      status,
      required_slots: batterySlots.map((slot) => slot.slot),
      present_slots: presentSlots,
      invalid_slots: invalidSlots,
      blocked_slots: blockedSlots
    },
    invariants: [
      'Frontend callers use HTTP JSON/OpenAPI only and never import runtime modules.',
      'The orchestrator is the backend entrypoint over runtime ports.',
      'Model and knowledge swaps must not change assistant.response.v1.',
      'Identity, tenant scope, secrets, privileged actions, and handoff policy remain deterministic backend policy, not model decisions.',
      'Descriptors expose adapter metadata only; no callables, prompts, credentials, tokens, cookies, raw customer data, or preview URLs.'
    ]
  };
}

function describeBatterySlot(slot, methods, port) {
  const [replacement_scope, public_boundary] = batteryContracts[slot] || [
    'package-local runtime adapter',
    'Replacement must preserve the required port methods and public answer contracts.'
  ];
  const missingMethods = methods.filter((method) => typeof port?.[method] !== 'function');
  return {
    slot,
    present: Boolean(port),
    kind: String(port?.kind || slot),
    current_adapter: String(port?.name || 'missing'),
    version: String(port?.version || 'missing'),
    status: String(port?.status || (port ? 'ready' : 'missing')),
    capabilities: Array.isArray(port?.capabilities) ? port.capabilities.map(String) : [],
    required_methods: methods,
    methods_present: missingMethods.length === 0,
    missing_methods: missingMethods,
    replacement_scope,
    public_boundary
  };
}

function sanitizeMetadata(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, item]) => item == null || ['string', 'number', 'boolean'].includes(typeof item))
      .map(([key, item]) => [String(key), item])
  );
}
