import type {
  EventLogDetail,
  LogFusion,
  LogFusionDetail,
  Timeline,
  TimelineParams,
} from './model';

import { requestClient } from '../request';

// 给订单使用
export function logFusionOrderList(params: {
  resourceId: string;
  size: number;
}) {
  return requestClient.get<LogFusion[]>('/log-fusion/log/order/list', {
    params,
  });
}

// 给订阅使用
export function logFusionSubscriptionList(params: {
  resourceId: string;
  size: number;
}) {
  return requestClient.get<LogFusion[]>('/log-fusion/log/subscription/list', {
    params,
  });
}

/**
 * @deprecated 替换
 * @param activityId
 * @param activityType
 * @returns LogFusionDetail
 */
export function getActivityDetail(activityId: string, activityType: string) {
  return requestClient.get<LogFusionDetail>(
    `/log-fusion/log/${activityId}/${activityType}`,
  );
}

/**
 * 给 type = operate 使用
 * @param operateId id
 * @returns info
 */
export function getLogInfo(operateId: string) {
  return requestClient.get<LogFusionDetail>(
    '/log-fusion/log/getOperateDetail',
    {
      params: { operateId },
    },
  );
}

/**
 * 给 type = event 使用
 * @param eventId id
 * @returns info
 */
export function getEventInfo(eventId: string) {
  return requestClient.get<EventLogDetail>('/log-fusion/log/getEventDetail', {
    params: { eventId },
  });
}

export function timelineLog(params: TimelineParams) {
  return requestClient.get<Timeline[]>('/log-fusion/log/timeline', {
    params,
  });
}

/**
 * 异步重推 webhook 事件
 * @param eventId 事件 ID
 * @param webhookEndpoint webhook 地址
 */
export function resendWebhookEvent(eventId: string, webhookEndpoint: string) {
  return requestClient.post<void>('/log-fusion/log/webhook/resend', {
    eventId,
    webhookEndpoint,
  });
}
