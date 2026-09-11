<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';
import type { MerchantRule, RuleQuery } from '#/api/risk/model';

import { nextTick, onMounted, reactive } from 'vue';
import { useRoute } from 'vue-router';

import { Page, useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { Button, Card, Input, message, Modal, Select } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { ruleDelete, ruleList, ruleSwapPriority, ruleToggle } from '#/api/risk';

import { buildColumns } from './data';
import RuleFormModal from './rule-form-modal.vue';

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: RuleFormModal,
});

const route = useRoute();

// 用 string 承载 enabled 三态（'true'/'false'/undefined），Select 不支持 boolean value
const filters = reactive<{
  action?: RuleQuery['action'];
  enabledStr?: 'false' | 'true';
  nameKeyword?: string;
  ruleType?: RuleQuery['ruleType'];
}>({
  ruleType: undefined,
  action: undefined,
  enabledStr: undefined,
  nameKeyword: undefined,
});

function buildQuery(): RuleQuery {
  return {
    ruleType: filters.ruleType,
    action: filters.action,
    enabled:
      filters.enabledStr === undefined
        ? undefined
        : filters.enabledStr === 'true',
    nameKeyword: filters.nameKeyword,
  };
}

const gridOptions: VxeGridProps = {
  columns: buildColumns({
    onEdit: handleEdit,
    onDelete: handleDelete,
    onToggle: handleToggle,
  }),
  height: 'auto',
  keepSource: true,
  rowConfig: {
    keyField: 'ruleId',
    isHover: true,
    drag: true, // 启用行拖拽
    useKey: true,
  },
  rowDragConfig: {
    trigger: 'cell',
    showIcon: true,
    showDragTip: true,
  },
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        const resp = await ruleList({
          ...buildQuery(),
          page: page.currentPage,
          size: page.pageSize,
        });
        // 适配后端 PageVo<T>{records,total} → vxe 期望的 {rows,total}
        return { rows: resp.records, total: resp.total };
      },
    },
  },
};

// 拖拽互换：忽略 dragPos，直接 swap 两行优先级（按 PRD 互换语义）
async function onRowDragend({
  dragRow,
  newRow,
}: {
  dragPos: 'bottom' | 'top';
  dragRow: MerchantRule;
  newRow: MerchantRule;
}) {
  if (
    !newRow ||
    !dragRow?.ruleId ||
    !newRow.ruleId ||
    dragRow.ruleId === newRow.ruleId
  ) {
    return;
  }
  try {
    await ruleSwapPriority(dragRow.ruleId, newRow.ruleId);
    message.success(
      $t('page.riskControl.rulesPage.swap.success', {
        a: dragRow.name,
        b: newRow.name,
      }),
    );
  } catch {
    message.error($t('page.riskControl.rulesPage.swap.conflict'));
  } finally {
    await gridApi.query();
  }
}

// vben Grid 不透传 @row-dragend；事件必须走 gridEvents 入口
const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions,
  gridEvents: {
    rowDragend: onRowDragend as any,
  },
});

function applyFilters() {
  gridApi.query();
}

function resetFilters() {
  filters.ruleType = undefined;
  filters.action = undefined;
  filters.enabledStr = undefined;
  filters.nameKeyword = undefined;
  gridApi.query();
}

function handleNewRule() {
  formModalApi.setData(null);
  formModalApi.open();
}

function handleEdit(row: MerchantRule) {
  formModalApi.setData({ rule: row });
  formModalApi.open();
}

function handleFormReload() {
  gridApi.query();
}

function getRuleTypeLabel(row: MerchantRule) {
  return row.ruleType === 'LIST'
    ? $t('page.riskControl.ruleType.list')
    : $t('page.riskControl.ruleType.frequency');
}

function getRuleActionLabel(row: MerchantRule) {
  if (row.action === 'ALLOW') return $t('page.riskControl.action.allow');
  if (row.action === 'REJECT') return $t('page.riskControl.action.reject');
  return $t('page.riskControl.action.request3ds');
}

async function handleDelete(row: MerchantRule) {
  if (!row.ruleId) return;
  Modal.confirm({
    title: $t('page.riskControl.common.confirm'),
    content: $t('page.riskControl.rulesPage.deleteConfirm', {
      name: row.name,
      type: getRuleTypeLabel(row),
      action: getRuleActionLabel(row),
    }),
    onOk: async () => {
      await ruleDelete(row.ruleId!);
      await gridApi.query();
    },
  });
}

async function handleToggle(row: MerchantRule, enabled: boolean) {
  if (!row.ruleId) return;
  await ruleToggle(row.ruleId, enabled);
  row.enabled = enabled;
}

// 从命中记录页跳转过来：自动滚动并高亮该规则
onMounted(async () => {
  const targetRuleId = route.query.ruleId as string | undefined;
  if (!targetRuleId) return;
  await nextTick();
  // 等数据加载后尝试滚动
  setTimeout(() => {
    const grid = gridApi.grid;
    if (!grid) return;
    const records: MerchantRule[] = grid.getData?.() ?? [];
    const idx = records.findIndex((r) => r.ruleId === targetRuleId);
    if (idx !== -1) {
      grid.scrollToRow?.(records[idx]);
      grid.setRowExpand?.(records[idx], true);
    }
  }, 300);
});
</script>

<template>
  <Page>
    <div class="container flex flex-col gap-2">
      <Card size="small" :bordered="false">
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <Select
            v-model:value="filters.ruleType"
            :placeholder="$t('page.riskControl.rulesPage.filters.type')"
            :allow-clear="true"
            class="w-40"
            :options="[
              { value: 'LIST', label: $t('page.riskControl.ruleType.list') },
              {
                value: 'FREQUENCY',
                label: $t('page.riskControl.ruleType.frequency'),
              },
            ]"
            @change="applyFilters"
          />
          <Select
            v-model:value="filters.action"
            :placeholder="$t('page.riskControl.rulesPage.filters.action')"
            :allow-clear="true"
            class="w-40"
            :options="[
              { value: 'ALLOW', label: $t('page.riskControl.action.allow') },
              { value: 'REJECT', label: $t('page.riskControl.action.reject') },
              {
                value: 'REQUEST_3DS',
                label: $t('page.riskControl.action.request3ds'),
              },
            ]"
            @change="applyFilters"
          />
          <Select
            v-model:value="filters.enabledStr"
            :placeholder="$t('page.riskControl.rulesPage.filters.status')"
            :allow-clear="true"
            class="w-32"
            :options="[
              { value: 'true', label: $t('page.riskControl.common.enabled') },
              { value: 'false', label: $t('page.riskControl.common.disabled') },
            ]"
            @change="applyFilters"
          />
          <Input.Search
            v-model:value="filters.nameKeyword"
            :placeholder="$t('page.riskControl.rulesPage.filters.nameKeyword')"
            class="w-60"
            @search="applyFilters"
          />
          <Button @click="resetFilters">
            {{ $t('page.riskControl.hitsPage.filters.reset') }}
          </Button>
          <Button type="primary" class="ml-auto" @click="handleNewRule">
            + {{ $t('page.riskControl.rulesPage.newRule') }}
          </Button>
        </div>
      </Card>

      <div class="mt-2 h-[calc(100vh-200px)]">
        <Grid />
      </div>
      <FormModal @reload="handleFormReload" />
    </div>
  </Page>
</template>
