import { useRoute, useRouter } from 'vue-router';

import { useTabs } from '@vben/hooks';

export function useMigrationRoute() {
  const router = useRouter();
  const route = useRoute();

  const taskId = route.params.taskId as null | string;
  const type = route.params.type as null | string;

  const { closeCurrentTab } = useTabs();
  async function toMigrationIndex() {
    await closeCurrentTab();
    await router.push(`/settings/migration`);
  }

  async function toMigrationAdd() {
    await closeCurrentTab();
    await router.push(`/settings/migration/configuration`);
  }

  async function topMigrationProductSelect(taskId: string) {
    await closeCurrentTab();
    await router.push({
      path: `/settings/migration/configuration/${taskId}`,
      query: { type: 'product-select' },
    });
  }

  async function topMigrationPreview(taskId: string) {
    await closeCurrentTab();
    await router.push({
      path: `/settings/migration/configuration/${taskId}`,
      query: { type: 'preview' },
    });
  }

  async function topMigrationMonitor(taskId: string) {
    await closeCurrentTab();
    await router.push({
      path: `/settings/migration/configuration/${taskId}`,
      query: { type: 'monitor' },
    });
  }

  async function toResultPage(taskId: string) {
    await closeCurrentTab();
    await router.push({
      path: `/settings/migration/configuration/${taskId}`,
      query: { type: 'result' },
    });
  }

  async function toSyncCardPage(taskId: string) {
    await closeCurrentTab();
    await router.push({
      path: `/settings/migration/configuration/${taskId}`,
      query: { type: 'syncCard' },
    });
  }

  async function toCardProgressPage(taskId: string) {
    await closeCurrentTab();
    await router.push({
      path: `/settings/migration/configuration/${taskId}`,
      query: { type: 'cardProgress' },
    });
  }

  async function toCardResultPage(taskId: string) {
    await closeCurrentTab();
    await router.push({
      path: `/settings/migration/configuration/${taskId}`,
      query: { type: 'cardResult' },
    });
  }

  async function toOrdermigrationPage(taskId: string) {
    await closeCurrentTab();
    await router.push({
      path: `/settings/migration/configuration/${taskId}`,
      query: { type: 'orderMigration' },
    });
  }

  return {
    taskId,
    type,
    toMigrationIndex,
    toMigrationAdd,
    topMigrationPreview,
    topMigrationMonitor,
    toResultPage,
    topMigrationProductSelect,
    toSyncCardPage,
    toCardProgressPage,
    toCardResultPage,
    toOrdermigrationPage,
  };
}
