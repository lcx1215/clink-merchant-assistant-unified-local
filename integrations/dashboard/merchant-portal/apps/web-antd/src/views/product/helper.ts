export function JSONParse<T = Record<string, any>>(value: unknown): T {
  if (!value) {
    return {} as T;
  }
  if (typeof value === 'object') {
    return value as T;
  }
  if (typeof value !== 'string') {
    return {} as T;
  }
  try {
    const res = JSON.parse(value);
    if (typeof res === 'string') {
      return JSON.parse(res) as T;
    }
    return (res || {}) as T;
  } catch {
    return {} as T;
  }
}
