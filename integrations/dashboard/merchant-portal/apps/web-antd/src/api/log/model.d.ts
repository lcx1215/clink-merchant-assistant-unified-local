export interface Timeline {
  timelineRemark: string;
  timelineTime: string;
}

export interface TimelineParams {
  // 第二页请求需要带上第一页lastIndex的time
  lastTime?: string;
  resourceId: string;
  size: number;
}

export interface WebhookDelivery {
  id: string;
  url: string;
  attemptedAt: string;
  statusCode: number;
  statusText: string;
  durationMs: null | number;
  requestHeaders: null | Record<string, string>;
  responseHeaders: null | Record<string, string>;
  responseBody: null | string;
  webhookKeyId: string;
}

export interface LogFusion {
  activityId: string;
  activityType: 'event' | 'operate';
  activityHttpMethod: string;
  activityStatusCode: string;
  activityRequestUrl: string;
  activityTime: string;
  activityRemark: string;
  responseBody?: string;
  activityOpUser?: string;
  deliveries?: WebhookDelivery[];
}

export interface LogFusionDetail {
  activityId: string;
  activityHttpMethod: string;
  activityStatusCode: string;
  activityRequestUrl: string;
  activityTime: string;
  activityRemark: string;
  activityOpName: string;
  ipAddress: string;
  userAgent: string;
  requestParams: string;
  responseBody: string;
}

export interface EventLogDetail {
  id: string;
  object: string;
  created: number;
  request?: any;
  type: string;
  data: { object: string };
}
