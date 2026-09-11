import type {
  RouteStrategyInfoData,
  RoutingStrategyExt,
  TrafficPercentageEntityList,
  VisualRouteFlow,
} from '../api/strategy-type';

import { createEmptyVisualFlow, VISUAL_RULE_VERSION } from './model';

export interface VisualStrategyModel {
  routingStrategyId?: string;
  routingStrategyName: string;
  paymentMethodType: string;
  priority: number;
  isActive: number;
  defaultRouteFallback: boolean;
  flow: VisualRouteFlow;
}

function normalizePaymentMethodType(paymentMethodType?: string) {
  return paymentMethodType || 'CARD';
}

export function buildVisualStrategyName(
  paymentMethodType: string,
  nameSuffix: string,
) {
  const prefix = normalizePaymentMethodType(paymentMethodType);
  const suffix = nameSuffix.trim();
  return suffix ? `${prefix} ${suffix}` : prefix;
}

export function extractVisualStrategyNameSuffix(
  routingStrategyName: string,
  paymentMethodType: string,
) {
  const paymentMethodPrefix = normalizePaymentMethodType(paymentMethodType);
  if (routingStrategyName === paymentMethodPrefix) {
    return '';
  }
  const prefix = `${paymentMethodPrefix} `;
  return routingStrategyName.startsWith(prefix)
    ? routingStrategyName.slice(prefix.length)
    : routingStrategyName;
}

export function parseStrategyExt(
  ext?: RouteStrategyInfoData['ext'],
): RoutingStrategyExt {
  if (!ext) {
    return {};
  }

  if (typeof ext === 'string') {
    try {
      return JSON.parse(ext) as RoutingStrategyExt;
    } catch {
      return {};
    }
  }

  return ext;
}

export function isVisualStrategy(strategy: RouteStrategyInfoData): boolean {
  return parseStrategyExt(strategy.ext).ruleVersion === VISUAL_RULE_VERSION;
}

export function fromStrategy(
  strategy?: RouteStrategyInfoData,
  paymentMethodType = 'CARD',
  priority = 1,
): VisualStrategyModel {
  if (!strategy) {
    const normalizedPaymentMethodType =
      normalizePaymentMethodType(paymentMethodType);
    return {
      routingStrategyName: buildVisualStrategyName(
        normalizedPaymentMethodType,
        'visual rule',
      ),
      paymentMethodType: normalizedPaymentMethodType,
      priority,
      isActive: 1,
      defaultRouteFallback: false,
      flow: createEmptyVisualFlow(),
    };
  }

  const ext = parseStrategyExt(strategy.ext);
  return {
    routingStrategyId: strategy.routingStrategyId,
    routingStrategyName: strategy.routingStrategyName,
    paymentMethodType: normalizePaymentMethodType(
      ext.paymentMethodType || paymentMethodType,
    ),
    priority: strategy.priority,
    isActive: strategy.isActive ?? 1,
    defaultRouteFallback: strategy.defaultRouteFallback,
    flow: ext.flow || createEmptyVisualFlow(),
  };
}

export function toStrategyPayload(model: VisualStrategyModel) {
  const trafficPercentageEntityList: TrafficPercentageEntityList[] =
    model.flow.allocation.map((item) => ({
      channelAlias: item.channelAlias,
      channelCode: item.channelCode,
      percentage: item.percentage,
    }));

  return {
    routingStrategyId: model.routingStrategyId,
    routingStrategyName: model.routingStrategyName,
    priority: model.priority,
    isActive: model.isActive ?? 1,
    defaultRouteFallback: model.defaultRouteFallback,
    conditions: {
      paymentMethodTypeList: [model.paymentMethodType],
    },
    trafficPercentageEntityList,
    ext: JSON.stringify({
      ruleVersion: VISUAL_RULE_VERSION,
      paymentMethodType: normalizePaymentMethodType(model.paymentMethodType),
      flow: model.flow,
    }),
  };
}

export function validateVisualFlow(model: VisualStrategyModel): string[] {
  const errors: string[] = [];
  if (!model.paymentMethodType) {
    errors.push('Payment method is required');
  }
  if (!model.routingStrategyName) {
    errors.push('Rule name is required');
  }

  const total = model.flow.allocation.reduce(
    (sum, item) => sum + Number(item.percentage || 0),
    0,
  );
  if (model.flow.allocation.length === 0 || total !== 100) {
    errors.push('Primary allocation must total 100%');
  }

  const conditionFields = new Set<string>();
  for (const condition of model.flow.conditions) {
    if (conditionFields.has(condition.field)) {
      errors.push('Each condition field can only be used once');
      break;
    }
    conditionFields.add(condition.field);
  }

  model.flow.allocation.forEach((item) => {
    if (item.percentage <= 0) {
      errors.push(`${item.channelAlias} allocation must be greater than 0`);
    }
    const strategy = item.failureStrategy;
    if (strategy?.type === 'error-codes') {
      if (!strategy.retryableInternalCodes?.length) {
        errors.push(`${item.channelAlias} retry codes are required`);
      }
      const fallback = strategy.fallbackAllocation || [];
      const fallbackTotal = fallback.reduce(
        (sum, alloc) => sum + Number(alloc.percentage || 0),
        0,
      );
      if (fallback.length === 0 || fallbackTotal !== 100) {
        errors.push(`${item.channelAlias} fallback allocation must total 100%`);
      }
      if (fallback.some((alloc) => alloc.channelAlias === item.channelAlias)) {
        errors.push(`${item.channelAlias} cannot retry to itself`);
      }
    }
  });

  return errors;
}
