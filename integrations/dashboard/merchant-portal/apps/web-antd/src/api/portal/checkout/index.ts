import { baseRequestClient } from '#/api/request';

export interface CheckoutSessionVo {
  url: string;
  sessionId?: string;
  customerId?: string;
  expireTime?: string;
}

// 用 MODE 而非 import.meta.env.DEV：--mode development 构建到测试服务器时 DEV=false，MODE 才能覆盖
function resolveCheckoutBaseURL(): string {
  return import.meta.env.MODE === 'uat'
    ? 'https://uat-api.clinkbill.com'
    : 'https://api.clinkbill.dev';
}

/**
 * 创建 Checkout Session（上线指引第三步用）。直连 checkout 网关，鉴权仅认 X-API-KEY。
 * 用无拦截器的 baseRequestClient：避免请求拦截器把后台登录态跨域注入网关；代价是需自取 .data。
 */
export async function createCheckoutSession(
  skKey: string,
  payload: Record<string, any>,
): Promise<CheckoutSessionVo> {
  const res = await baseRequestClient.post('/api/checkout/session', payload, {
    baseURL: resolveCheckoutBaseURL(),
    headers: {
      'X-API-KEY': skKey,
      'X-Timestamp': String(Date.now()),
    },
  });
  const body = res?.data || {};
  const result = (body.data ?? body) as CheckoutSessionVo;
  // 网关业务失败是 HTTP 200 + 信封（无 url），不透传后端 msg（可能乱码），仅留原始信封供联调
  if (!result?.url) {
    console.error('创建 Checkout Session 未返回 url，网关原始响应：', body);
  }
  return result;
}
