const INTERNAL_SOURCE_NAMES = new Set([
  'implementation_playbook',
  'support_workflows',
  'support_guidance',
  'internal',
  'internal_workflow'
]);

export function isCustomerVisibleKnowledge(item = {}) {
  if (!item || typeof item !== 'object') return false;

  const metadata = item.metadata;
  if (metadata !== undefined && metadata !== null && (
    typeof metadata !== 'object'
    || Array.isArray(metadata)
    || hasConflictingClassification(metadata)
  )) return false;
  if (hasConflictingClassification(item)) return false;

  const visibility = aliasValues(item, ['visibility', 'audience']);
  const customerFlags = ['customer_visible', 'customerVisible']
    .filter((key) => Object.hasOwn(item, key) && item[key] !== undefined);
  const explicitlyCustomerVisible = visibility.some((value) => (
    value === 'customer' || value === 'public'
  ));

  return customerFlags.some((key) => item[key] === true) || explicitlyCustomerVisible;
}

function hasConflictingClassification(item) {
  const source = aliasValues(item, ['source']);
  const sourcePath = aliasValues(item, ['source_path', 'sourcePath']);
  const sourceKind = aliasValues(item, ['source_kind', 'sourceKind']);
  const mountId = aliasValues(item, ['mount_id', 'mountId']);
  const evidenceRole = aliasValues(item, ['evidence_role', 'evidenceRole']);
  const visibility = aliasValues(item, ['visibility', 'audience']);
  const customerFlags = ['customer_visible', 'customerVisible']
    .filter((key) => Object.hasOwn(item, key) && item[key] !== undefined);

  if (
    [source, sourcePath, sourceKind, mountId, evidenceRole, visibility]
      .some((values) => values === null)
    || hasBlankStringAlias(item, ['visibility', 'audience'])
    || customerFlags.some((key) => item[key] !== true)
  ) return true;

  return evidenceRole.some((value) => value !== 'public_reference')
    || [...source, ...sourcePath, ...sourceKind, ...mountId].some(isInternalSource)
    || (visibility.length > 0 && !visibility.every((value) => (
      value === 'customer' || value === 'public'
    )));
}

function hasBlankStringAlias(item, keys) {
  return keys.some((key) => (
    Object.hasOwn(item, key)
    && item[key] !== undefined
    && typeof item[key] === 'string'
    && !item[key].trim()
  ));
}

function aliasValues(item, keys) {
  const values = [];
  for (const key of keys) {
    if (!Object.hasOwn(item, key) || item[key] === undefined || item[key] === null) continue;
    if (!['string', 'number'].includes(typeof item[key])) return null;
    const value = String(item[key]).trim().toLowerCase();
    if (value) values.push(value);
  }
  return values;
}

function isInternalSource(value) {
  return INTERNAL_SOURCE_NAMES.has(value)
    || /(?:^|[./\\_-])(?:implementation_playbook|support_workflows|support_guidance|internal_workflow)(?:$|[./\\_-])/u.test(value)
    || /(?:^|[./\\\s_-])(?:skill|workflow-internal|operator|staff|private|internal)(?:$|[./\\\s_-])/u.test(value);
}
