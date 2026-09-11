import type { RouteLocationNormalizedLoaded } from 'vue-router';

import type { AssistantPageContext } from '#/api/assistant-support';

import { preferences } from '@vben/preferences';

import { useMerchantStore } from '#/store/merchant';
import { storageEnableStaging } from '#/utils/staging';

const PRODUCT_AREAS: Array<[RegExp, string, string]> = [
  [/(^\/developer|webhook|api-key|polish-skill)/i, 'Developers', 'developer'],
  [/(^\/balances|payout)/i, 'Balances', 'balance'],
  [/^\/customers?/i, 'Customers', 'customer'],
  [/^\/transactions?/i, 'Transactions', 'transaction'],
  [/^\/subscriptions?/i, 'Subscriptions', 'subscription'],
  [/(^\/products?|coupon|promo)/i, 'Products', 'product'],
  [/^\/settings/i, 'Settings', 'settings'],
  [/^\/risk/i, 'Risk', 'risk'],
  [/^\/kyb/i, 'Onboarding', 'onboarding'],
  [/^\/data-insights/i, 'Data Insights', 'analytics'],
  [/^\/home|^\/dashboard/i, 'Home', 'home'],
];

const SENSITIVE_LABEL_RE =
  /secret|token|password|cookie|authorization|api[_ -]?key|signing|credential|otp|private[_ -]?key|cvv|card number|密码|密钥|私钥|令牌|验证码|证件|身份证|银行卡|卡号/i;

function routePattern(route: RouteLocationNormalizedLoaded) {
  return route.matched.at(-1)?.path || route.path || '/';
}

function resolveProduct(route: RouteLocationNormalizedLoaded) {
  const source = `${route.path} ${String(route.name || '')}`;
  const found = PRODUCT_AREAS.find(([pattern]) => pattern.test(source));
  return {
    area: found?.[1] || 'Merchant Console',
    entityType: found?.[2],
  };
}

function sanitizeContextText(value: unknown, maxLength = 360) {
  const text = String(value || '')
    .replaceAll(/\s+/g, ' ')
    .trim();

  if (!text || SENSITIVE_LABEL_RE.test(text)) {
    return '';
  }

  return text.slice(0, maxLength);
}

function sanitizeVisibleText(value: unknown, maxLength = 900) {
  return String(value || '')
    .replaceAll(/\s+/g, ' ')
    .split(/(?<=[。！？.!?])\s+| {2,}/)
    .map((item) => item.trim())
    .filter((item) => item && !SENSITIVE_LABEL_RE.test(item))
    .join(' ')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer [redacted]')
    .replace(/\b(pk|sk)(test|live|uat|prod)_[A-Za-z0-9_-]{8,}\b/gi, '[redacted_key]')
    .slice(0, maxLength);
}

function collectVisiblePageText(maxLength = 900) {
  return [...document.querySelectorAll<HTMLElement>('[data-assistant-safe-context]')]
    .map((element) => sanitizeVisibleText(element.innerText || element.textContent || '', maxLength))
    .filter(Boolean)
    .join(' ')
    .slice(0, maxLength);
}

function scrollPercent() {
  const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
  const maxScroll =
    document.documentElement.scrollHeight - window.innerHeight || 0;
  if (maxScroll <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((scrollTop / maxScroll) * 100)));
}

function hasMerchantSelected() {
  try {
    return Boolean(useMerchantStore().currentMechantId);
  } catch {
    return false;
  }
}

export function collectAssistantPageContext(
  route: RouteLocationNormalizedLoaded,
): AssistantPageContext {
  const { area, entityType } = resolveProduct(route);
  const routeShape = routePattern(route);
  const routeName = sanitizeContextText(route.name || routeShape, 120);
  const title = sanitizeContextText(area, 120);
  const visiblePageText = collectVisiblePageText();

  return {
    url: routeShape,
    title,
    product_area: area,
    entity_type: entityType,
    visible_section: [routeName, routeShape].filter(Boolean).join(':'),
    visible_text: [area, routeName, routeShape, visiblePageText]
      .filter(Boolean)
      .join(' | ')
      .slice(0, 1100),
    scroll_percent: scrollPercent(),
    safe_metadata: {
      app: 'web-antd',
      environment: storageEnableStaging() ? 'staging' : 'default',
      has_merchant: hasMerchantSelected(),
      locale: preferences.app.locale,
      route_name: String(route.name || ''),
      route_pattern: routeShape,
    },
  };
}
