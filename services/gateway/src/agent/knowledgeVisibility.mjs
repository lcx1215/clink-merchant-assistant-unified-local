const INTERNAL_SOURCE_NAMES = new Set([
  'implementation_playbook',
  'support_workflows',
  'support_guidance',
  'internal',
  'internal_workflow'
]);

export function isCustomerVisibleKnowledge(item = {}) {
  if (!item || typeof item !== 'object') return false;

  const source = String(item.source || '').trim().toLowerCase();
  const sourceKind = String(item.source_kind || item.sourceKind || '').trim().toLowerCase();
  const mountId = String(item.mount_id || item.mountId || '').trim().toLowerCase();
  const evidenceRole = String(item.evidence_role || item.evidenceRole || '').trim().toLowerCase();
  const visibility = String(item.visibility || item.audience || '').trim().toLowerCase();
  const explicitlyCustomerVisible = ['customer', 'public'].includes(visibility);

  if (
    evidenceRole && evidenceRole !== 'public_reference'
    || [source, sourceKind].some((value) => INTERNAL_SOURCE_NAMES.has(value))
    || [source, sourceKind, mountId].some((value) => (
      /(?:^|[-_])(?:skill|workflow-internal|operator|staff|private|internal)(?:$|[-_])/u.test(value)
    ))
    || (visibility && !explicitlyCustomerVisible)
  ) return false;

  return item.customer_visible === true
    || item.customerVisible === true
    || explicitlyCustomerVisible;
}
