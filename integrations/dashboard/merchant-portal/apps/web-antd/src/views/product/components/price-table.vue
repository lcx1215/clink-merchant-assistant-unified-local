<script setup lang="ts">
import type { ColumnsType } from 'ant-design-vue/es/table';

import { h } from 'vue';

import { $t } from '@vben/locales';

import { MoreOutlined } from '@ant-design/icons-vue';
import { Button, Dropdown, Menu, MenuItem, Table } from 'ant-design-vue';

import { LocalTimeTooltip } from '#/components/common/index';

import PriceRow from './price-row.vue';

defineProps<{
  data: any;
  defaultPrice?: string;
}>();

const emit = defineEmits(['edit', 'delete']);

const handleDropdownClick = (e: any, item: any) => {
  switch (e.key) {
    case 'delete': {
      emit('delete', item);
      break;
    }
    case 'edit': {
      emit('edit', item);
      break;
    }
  }
};

const columns: ColumnsType = [
  {
    title: $t('product.price'),
    dataIndex: 'price',
  },
  {
    title: $t('product.refs'),
    dataIndex: 'refs',
    width: 120,
    customRender({ value }) {
      return $t('product.refsCount', { count: value });
    },
  },
  {
    title: $t('product.priceId'),
    dataIndex: 'priceId',
  },
  {
    title: $t('product.createdAt'),
    dataIndex: 'createTime',
    customRender: ({ value }) => {
      return h(LocalTimeTooltip, { value });
    },
  },
  {
    title: $t('product.updatedAt'),
    dataIndex: 'updateTime',
  },
  {
    title: '',
    dataIndex: 'action',
    width: 100,
  },
];
</script>
<template>
  <Table
    size="middle"
    :columns="columns"
    :pagination="false"
    :data-source="data"
  >
    <template #bodyCell="{ column, record }">
      <template v-if="column.dataIndex === 'price'">
        <PriceRow :default-price="defaultPrice" :item="record" />
      </template>

      <template v-if="column.dataIndex === 'action'">
        <slot name="actions" :record="record">
          <Dropdown placement="bottomRight">
            <template #overlay>
              <Menu @click="handleDropdownClick($event, record)">
                <MenuItem key="edit">
                  <span v-access:code="['product:price:edit']">
                    {{ $t('pages.common.edit') }}
                  </span>
                </MenuItem>
                <MenuItem key="delete">
                  <span v-access:code="['product:price:delete']">
                    {{ $t('pages.common.delete') }}
                  </span>
                </MenuItem>
              </Menu>
            </template>
            <Button v-if="!record.mirroring" size="small">
              <MoreOutlined class="rotate-90" />
            </Button>
          </Dropdown>
        </slot>
      </template>
    </template>
  </Table>
</template>
