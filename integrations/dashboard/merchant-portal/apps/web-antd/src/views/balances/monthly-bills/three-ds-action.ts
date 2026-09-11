export type ThreeDsMethod = 'GET' | 'POST';

/** 对接口运行时返回值做校验，避免未知 method 被静默当成 GET。 */
export function resolveThreeDsMethod(method: unknown): ThreeDsMethod {
  if (method === 'GET' || method === 'POST') {
    return method;
  }
  throw new Error(`Unsupported 3DS method: ${String(method)}`);
}
