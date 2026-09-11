import type {
  FailureStrategy,
  TrafficPercentageEntityList,
  VisualAllocation,
  VisualRouteFlow,
} from '../api/strategy-type';
import type { RoutePropertiesEntity } from '../api/model';
import type { MerchantChannelCoinfig } from '#/api/settings/chanel-config';

export const VISUAL_RULE_VERSION = 'VISUAL_FLOW_V1';

export function createEmptyFailureStrategy(): FailureStrategy {
  return {
    type: 'none',
    retryableInternalCodes: [],
    fallbackAllocation: [],
  };
}

export function createVisualAllocation(
  channel: TrafficPercentageEntityList,
): VisualAllocation {
  return {
    ...channel,
    failureStrategy: createEmptyFailureStrategy(),
  };
}

export function createDefaultVisualAllocation(
  paymentMethodType: string,
  routeProperties: RoutePropertiesEntity[],
  channels: MerchantChannelCoinfig[],
): VisualAllocation[] {
  if (!paymentMethodType || !routeProperties.length || !channels.length) {
    return [];
  }

  const channelsByConfigId = new Map(
    channels
      .filter((item) => item.status === 'Active' && !!item.channelConfigId)
      .map((item) => [item.channelConfigId, item]),
  );

  const matchedProperty = routeProperties.find(
    (item) =>
      item.paymentMethod === paymentMethodType &&
      item.isActive === 1 &&
      channelsByConfigId.has(item.channelConfigId),
  );
  const matchedChannel = matchedProperty
    ? channelsByConfigId.get(matchedProperty.channelConfigId)
    : undefined;

  if (!matchedChannel) {
    return [];
  }

  return [
    createVisualAllocation({
      channelAlias: matchedChannel.channelAlias,
      channelCode: matchedChannel.channelCode,
      percentage: 100,
    }),
  ];
}

export function createEmptyVisualFlow(): VisualRouteFlow {
  return {
    conditions: [],
    allocation: [],
  };
}

export function normalizeFailureStrategy(
  strategy?: FailureStrategy,
): FailureStrategy {
  if (!strategy) {
    return createEmptyFailureStrategy();
  }

  return {
    type: strategy.type || 'none',
    retryableInternalCodes: strategy.retryableInternalCodes || [],
    fallbackAllocation: strategy.fallbackAllocation || [],
  };
}
