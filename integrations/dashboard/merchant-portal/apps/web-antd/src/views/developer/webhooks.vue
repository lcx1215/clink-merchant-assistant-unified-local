<script setup lang="ts">
import type { MenuClickEventHandler } from 'ant-design-vue/es/menu/src/interface';
import type { ColumnsType } from 'ant-design-vue/es/table';

import type { Webhook } from '#/api/portal/webhook/model';

import { computed, h, onMounted, ref } from 'vue';

import { useAccess } from '@vben/access';
import { useVbenDrawer } from '@vben/common-ui';
import { $t, I18nT } from '@vben/locales';

import { MoreOutlined } from '@ant-design/icons-vue';
import { useClipboard } from '@vueuse/core';
import {
  Dropdown,
  Menu,
  MenuItem,
  message,
  Modal,
  Table,
} from 'ant-design-vue';

import {
  webhookChangeStatus,
  webhookDelete,
  webhookList,
} from '#/api/portal/webhook';
import { LocalTimeTooltip } from '#/components/common';
import { OptionsTag } from '#/components/table';
import { useMerchantStore } from '#/store/merchant';

import { webhookStatusOptions } from './data';
import webhooksDrawer from './webhooks-drawer.vue';
import webhooksInfoDrawer from './webhooks-info-drawer.vue';

const columns: ColumnsType = [
  {
    title: 'Endpoint',
    dataIndex: 'endpoint',
  },
  {
    title: $t('developer.description'),
    dataIndex: 'remark',
  },
  {
    title: 'Listening to',
    dataIndex: 'eventType',
    customRender({ value }) {
      if (!value) {
        return '0 events';
      }
      const length = value?.split?.(',')?.length ?? 0;
      return `${length} events`;
    },
  },
  {
    title: $t('developer.signaturekey'),
    dataIndex: 'signKey',
  },
  {
    title: $t('developer.createTime'),
    dataIndex: 'createTime',
    customRender({ value }) {
      return h(LocalTimeTooltip, { value });
    },
  },
  {
    title: $t('pages.common.action'),
    dataIndex: 'action',
    minWidth: 60,
    align: 'left',
  },
];

function handleDelete(record: any) {
  Modal.confirm({
    title: $t('pages.common.tip'),
    centered: true,
    okButtonProps: { danger: true },
    content: $t('developer.confirmDelete'),
    maskClosable: true,
    onOk: async () => {
      await webhookDelete([record.webhookKeyId]);
      await reloadData();
    },
  });
}

function handleDropdownClick(
  e: Parameters<MenuClickEventHandler>['0'],
  record: any,
) {
  // 与rowClick冲突 需要阻止事件冒泡
  e.domEvent.stopPropagation();
  switch (e.key) {
    case 'delete': {
      handleDelete(record);
      break;
    }
    case 'edit': {
      handleEdit(record);
      break;
    }
    case 'status': {
      const newStatus = record.status === '0' ? '1' : '0';
      const newStatusText =
        newStatus === '0'
          ? $t('developer.actionDisabled')
          : $t('developer.actionActive');
      handleChangeStatus(record, newStatus, newStatusText);
      break;
    }
  }
}

function handleChangeStatus(record: any, status: string, statusText: string) {
  Modal.confirm({
    title: $t('pages.common.changeStatus'),
    centered: true,
    maskClosable: true,
    okButtonProps: { danger: true },
    content: $t('developer.confirmChangeStatus', [statusText]),
    onOk: async () => {
      await webhookChangeStatus(record.webhookKeyId, status);
      await reloadData();
    },
  });
}

const { copy } = useClipboard({ legacy: true });
function handlePreviewKey(key: string) {
  Modal.confirm({
    title: $t('pages.common.tip'),
    centered: true,
    maskClosable: true,
    okText: $t('pages.common.copy'),
    content: h('div', { class: 'font-bold' }, key),
    onOk: async () => {
      await copy(key);
      message.success($t('developer.copySuccess'));
    },
  });
}
const [WebhooksDrawer, webhooksDrawerApi] = useVbenDrawer({
  connectedComponent: webhooksDrawer,
});

function handleAdd() {
  webhooksDrawerApi.setData({});
  webhooksDrawerApi.open();
}

function handleEdit(record: any) {
  webhooksDrawerApi.setData({ id: record.webhookKeyId });
  webhooksDrawerApi.open();
}

const [WebhookInfoDrawer, infoDrawerApi] = useVbenDrawer({
  connectedComponent: webhooksInfoDrawer,
});
function handleInfo(record: any) {
  infoDrawerApi.setData({ webhookInfo: record });
  infoDrawerApi.open();
}

const merchantStore = useMerchantStore();
const dataSource = ref<Webhook[]>([]);
const loading = ref(false);

async function reloadData() {
  // 未选中商户 不处理
  if (!merchantStore.currentMechantId) {
    return;
  }
  loading.value = true;
  try {
    // 根据商户ID获取
    const resp = await webhookList(merchantStore.currentMechantId);
    dataSource.value = resp.rows;
  } finally {
    loading.value = false;
  }
}
onMounted(reloadData);

const { hasAccessByCodes } = useAccess();

/** 开发者文档地址（关键 Events 说明里的验签参考链接） */
const DOC_URL = 'https://docs.clinkbill.com/api-reference/introduction';

/** 关键 Events 订阅指引：按业务对象分组（组标题与事件名均为后端约定字面量，对齐原型） */
const keyEventGroups = computed(() => [
  {
    title: 'Checkout Session',
    desc: $t('developer.keyEvents.checkoutDesc'),
    events: ['session.complete', 'session.expired'],
  },
  {
    title: 'Order',
    desc: $t('developer.keyEvents.orderDesc'),
    events: [
      'order.created',
      'order.next_action',
      'order.succeeded',
      'order.failed',
    ],
  },
  {
    title: 'Refund',
    desc: $t('developer.keyEvents.refundDesc'),
    events: ['refund.created', 'refund.succeeded', 'refund.failed'],
  },
  {
    title: 'Subscription',
    desc: $t('developer.keyEvents.subscriptionDesc'),
    events: [
      'subscription.created',
      'subscription.activated',
      'subscription.trialing',
      'subscription.past_due',
      'subscription.cancelled',
      'subscription.incomplete_expired',
    ],
  },
  {
    title: 'Invoice',
    desc: $t('developer.keyEvents.invoiceDesc'),
    events: ['invoice.open', 'invoice.paid', 'invoice.void'],
  },
]);
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex items-center justify-between gap-4">
      <span class="text-muted-foreground text-sm">
        {{ $t('developer.webhookIntro') }}
      </span>
      <a-button
        v-if="hasAccessByCodes(['portal:webhook:add'])"
        type="primary"
        @click="handleAdd"
      >
        {{ $t('pages.common.add') }}
      </a-button>
    </div>
    <Table
      :columns="columns"
      :custom-row="
        (record) => {
          return {
            onClick: () => handleInfo(record),
          };
        }
      "
      :data-source="dataSource"
      :loading="loading"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'endpoint'">
          <div class="flex items-center gap-2">
            <div>{{ record.endpoint }}</div>
            <OptionsTag
              :options="webhookStatusOptions()"
              :value="record.status"
            />
          </div>
        </template>
        <template v-if="column.dataIndex === 'signKey'">
          <div class="flex items-center gap-2">
            <div>{{ record.signKey.slice(0, 4) }} ∗∗∗∗</div>
            <a-button
              size="small"
              type="link"
              @click.stop="handlePreviewKey(record.signKey)"
            >
              {{ $t('developer.show') }}
            </a-button>
          </div>
        </template>
        <template v-if="column.dataIndex === 'action'">
          <!-- 这里需要阻止冒泡 防止点击的时候出现详情 -->
          <Dropdown
            placement="bottomRight"
            @click="(e: any) => e.stopPropagation()"
          >
            <template #overlay>
              <Menu @click="(e) => handleDropdownClick(e, record)">
                <MenuItem
                  v-if="hasAccessByCodes(['portal:webhook:edit'])"
                  key="edit"
                >
                  <div v-access:code="['portal:webhook:edit']">
                    {{ $t('pages.common.edit') }}
                  </div>
                </MenuItem>
                <MenuItem
                  v-if="hasAccessByCodes(['portal:webhook:edit'])"
                  key="status"
                >
                  <div v-access:code="['portal:webhook:edit']">
                    {{
                      record.status === '0'
                        ? $t('pages.common.actionActive')
                        : $t('pages.common.actionDisabled')
                    }}
                  </div>
                </MenuItem>
                <MenuItem
                  v-if="hasAccessByCodes(['portal:webhook:remove'])"
                  key="delete"
                >
                  <div
                    v-access:code="['portal:webhook:remove']"
                    class="text-red-500"
                  >
                    {{ $t('pages.common.delete') }}
                  </div>
                </MenuItem>
              </Menu>
            </template>
            <template #default>
              <MoreOutlined class="mr-3 rotate-90 text-[20px]" />
            </template>
          </Dropdown>
        </template>
      </template>
    </Table>
    <!-- 关键 Events（对齐原型：白底卡片 + 分隔线列表 + 左右网格） -->
    <div class="bg-card border-border mt-4 rounded-lg border p-5">
      <div class="text-foreground mb-1 text-base font-semibold">
        {{ $t('developer.keyEvents.title') }}
      </div>
      <I18nT
        scope="global"
        keypath="developer.keyEvents.intro"
        tag="p"
        class="text-muted-foreground mb-2 text-sm leading-relaxed"
      >
        <template #doc>
          <a :href="DOC_URL" target="_blank" class="text-primary">
            {{ $t('developer.developerDocumentation') }}
          </a>
        </template>
      </I18nT>

      <div class="flex flex-col">
        <div
          v-for="group in keyEventGroups"
          :key="group.title"
          class="border-border grid grid-cols-1 gap-x-4 gap-y-2 border-t py-3 md:grid-cols-[150px_1fr]"
        >
          <h4 class="text-foreground text-sm font-semibold leading-snug">
            {{ group.title }}
          </h4>
          <div>
            <p class="text-muted-foreground mb-2 text-xs leading-relaxed">
              {{ group.desc }}
            </p>
            <div class="flex flex-wrap gap-1.5">
              <code
                v-for="event in group.events"
                :key="event"
                class="bg-muted text-foreground/80 border-border rounded border px-1.5 py-0.5 font-mono text-[11px]"
              >
                {{ event }}
              </code>
            </div>
          </div>
        </div>
      </div>
    </div>

    <WebhooksDrawer @reload="reloadData" />
    <WebhookInfoDrawer />
  </div>
</template>

<style scoped>
:deep(.ant-table-row) {
  cursor: pointer;
}
</style>
