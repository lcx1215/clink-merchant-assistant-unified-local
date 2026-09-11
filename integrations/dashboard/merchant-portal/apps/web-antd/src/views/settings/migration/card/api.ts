import { requestClient } from '#/api/request';

/**
 * 启动卡号迁移
 * @param taskId 迁移任务ID
 * @returns void
 */
export function startCardMigration(taskId: string) {
  return requestClient.postWithMsg<void>(
    `/migration/task/${taskId}/card-forwarding`,
  );
}

export interface CardMigrationProgress {
  /** pending为初始化 */
  status: 'COMPLETE' | 'IN_PROGRESS' | 'PAUSED' | 'PENDING';
  totalCards: number;
  migratedCards: number;
  failedCards: number;
  skippedCards: number;
  progressPercentage: number;
  startTime: string;
  completionTime?: any;
  estimatedRemainingMinutes: number;
  successRate: number;
  duration: string;
}

/**
 * 获取卡号迁移进度
 * @param taskId 迁移任务ID
 * @returns 卡号迁移进度
 */
export function getCardMigrationProgress(taskId: string) {
  return requestClient.get<CardMigrationProgress>(
    `/migration/task/${taskId}/card-forwarding/progress`,
  );
}

/**
 * 暂停卡号迁移
 * @param taskId 迁移任务ID
 * @returns void
 */
export function pauseCardMigration(taskId: string) {
  return requestClient.postWithMsg<void>(
    `/migration/task/${taskId}/card-forwarding/pause`,
  );
}

/**
 * 恢复卡号迁移
 * @param taskId 迁移任务ID
 * @returns void
 */
export function resumeCardMigration(taskId: string) {
  return requestClient.postWithMsg<void>(
    `/migration/task/${taskId}/card-forwarding/resume`,
  );
}
