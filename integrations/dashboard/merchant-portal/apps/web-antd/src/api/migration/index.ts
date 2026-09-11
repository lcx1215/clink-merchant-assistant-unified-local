import type { PageQuery, PageResult } from '../common';
import type { GrayScaleData } from './gray';
import type {
  ConnectStripAccountRequest,
  ConnectStripAccountResponse,
  ErrorObject,
  MigrationDashBoardData,
  MigrationStatisticsCompleteResponse,
  MigrationStatisticsInProgressResponse,
  PreviewData,
  StripeProduct,
} from './model';

import { requestClient } from '../request';

/**
 * 连接stripe账户
 * @param data data
 * @returns void
 */
export function connectStripAccount(data: ConnectStripAccountRequest) {
  return requestClient.postWithMsg<ConnectStripAccountResponse>(
    '/migration/task/connectAccount',
    data,
    { timeout: 30_000 },
  );
}

/**
 * migrationTasksCount 获取迁移任务列表统计信息
 * @returns data
 */
export function migrationTaskDashboard() {
  return requestClient.get<MigrationDashBoardData>(
    '/migration/task/migrationTasksCount',
  );
}

/**
 * dsadasdasa
 * @param taskId 任务id
 * @returns void
 */
export function dataCollectStep2(taskId: string) {
  return requestClient.get<PreviewData>('/migration/task/dataCollect', {
    params: { taskId },
  });
}

export function confirmMigration(data: Partial<ConnectStripAccountRequest>) {
  return requestClient.postWithMsg('/migration/task/confirmMigration', data);
}

export function reviewMigrationData(
  taskId: string,
  stripeProductIds?: string[],
) {
  return requestClient.postWithMsg<PreviewData>('/migration/task/reviewData', {
    taskId,
    stripeProductIds: stripeProductIds || [],
  });
}

// 第六步: 统计数据同步数量（未处理完的状态）
export function migrationStatisticsInProgress(taskId: string) {
  return requestClient.get<MigrationStatisticsInProgressResponse>(
    '/migration/task/migrationStatisticsInProgress',
    {
      params: { taskId },
    },
  );
}

// 第七步: 统计数据同步数量（处理完的状态）
export function migrationStatisticsComplete(taskId: string) {
  return requestClient.get<MigrationStatisticsCompleteResponse>(
    '/migration/task/migrationStatisticsComplete',
    {
      params: { taskId },
    },
  );
}

export function pauseMigration(taskId: string) {
  return requestClient.postWithMsg(
    '/migration/task/pauseMigration',
    {},
    { params: { taskId } },
  );
}

export function resumeMigration(taskId: string) {
  return requestClient.postWithMsg(
    '/migration/task/resumeMigration',
    {},
    { params: { taskId } },
  );
}

export function migrationErrorList(params?: PageQuery) {
  return requestClient.get<PageResult<ErrorObject>>(
    '/migration/task/getMigrationErrorData',
    { params },
  );
}

export function getStripeProductList(taskId: string) {
  return requestClient.post<StripeProduct[]>(
    '/migration/task/reviewDataReturnProductList',
    {
      taskId,
    },
  );
}

/**
 * 获取灰度迁移任务状态
 * @param taskId 任务id
 * @returns 灰度迁移任务状态
 */
export function migrationGrayscaleList(taskId: string) {
  return requestClient.get<GrayScaleData>(
    `/migration/task/grayscale/status/${taskId}`,
  );
}

/**
 * 设置灰度迁移任务百分比
 * @param taskId 任务id
 * @param percentage 百分比
 * @returns void
 */
export function migrationGrayscalePercentage(
  taskId: string,
  percentage: number,
) {
  return requestClient.post<void>(
    `/migration/task/grayscale/config/${taskId}`,
    {
      percentage,
    },
  );
}
