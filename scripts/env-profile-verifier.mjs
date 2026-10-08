export function validateLiteralAssignments(source, expectedAssignments) {
  const assignments = new Map();
  for (const line of String(source || '').split(/\r?\n/u)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/u);
    if (!match) continue;
    const values = assignments.get(match[1]) || [];
    values.push(match[2].trim());
    assignments.set(match[1], values);
  }

  const failures = [];
  for (const [key, expected] of Object.entries(expectedAssignments)) {
    const values = assignments.get(key) || [];
    if (values.length === 0) {
      failures.push(`local_env_missing:${key}`);
    } else if (values.length > 1) {
      failures.push(`local_env_duplicate:${key}`);
    } else if (values[0] !== expected) {
      failures.push(`local_env_invalid:${key}`);
    }
  }
  return failures;
}
