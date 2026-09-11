<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';

import { useVbenDrawer, useVbenModal } from '@vben/common-ui';
import { getVxePopupContainer } from '@vben/utils';

import { Popconfirm, Space } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  emailTemplateDelete,
  emailTemplateList,
} from '#/api/tool/mail-template';

import { columns } from './data';
import mailTemplateDrawer from './mail-template-drawer.vue';
import sendMailModal from './send-mail-modal.vue';

const gridOptions: VxeGridProps = {
  checkboxConfig: {
    // 高亮
    highlight: true,
    // 翻页时保留选中状态
    reserve: true,
  },
  columns,
  height: 'auto',
  keepSource: true,
  pagerConfig: {
    enabled: false,
  },
  proxyConfig: {
    ajax: {
      query: async () => {
        const resp = await emailTemplateList();
        return {
          rows: resp,
          total: resp.length,
        };
      },
    },
  },
  rowConfig: {
    keyField: 'templateName',
  },
  id: 'tools-mail-template-index',
  showOverflow: false,
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
});

const [MailTemplateDrawer, drawerApi] = useVbenDrawer({
  connectedComponent: mailTemplateDrawer,
});

function handleAdd() {
  drawerApi.setData({});
  drawerApi.open();
}

async function handleEdit(record: any) {
  drawerApi.setData({ id: record.templateName });
  drawerApi.open();
}

async function handleDelete(row: any) {
  await emailTemplateDelete(row.templateName);
  await tableApi.query();
}

const [SendMailModal, sendMailModalApi] = useVbenModal({
  connectedComponent: sendMailModal,
});
function handleSendMail(record: any) {
  sendMailModalApi.setData({ templateName: record.templateName });
  sendMailModalApi.open();
}

const isDev = import.meta.env.MODE === 'development';
</script>

<template>
  <div class="h-[calc(100vh-120px)] overflow-hidden">
    <BasicTable table-title="邮件模板列表">
      <template #toolbar-tools>
        <Space>
          <a-button type="primary" @click="handleAdd">
            {{ $t('pages.common.add') }}
          </a-button>
        </Space>
      </template>
      <template #action="{ row }">
        <Space>
          <ghost-button v-if="isDev" @click.stop="handleSendMail(row)">
            发送
          </ghost-button>
          <ghost-button @click.stop="handleEdit(row)">
            {{ $t('pages.common.edit') }}
          </ghost-button>
          <Popconfirm
            :get-popup-container="getVxePopupContainer"
            placement="left"
            :title="$t('pages.common.confirmDelete')"
            @confirm="handleDelete(row)"
          >
            <ghost-button danger @click.stop="">
              {{ $t('pages.common.delete') }}
            </ghost-button>
          </Popconfirm>
        </Space>
      </template>
    </BasicTable>
    <MailTemplateDrawer @reload="tableApi.query()" />
    <SendMailModal />
  </div>
</template>
