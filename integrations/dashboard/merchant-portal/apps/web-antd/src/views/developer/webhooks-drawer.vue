<script setup lang="tsx">
import { computed, defineComponent, ref } from 'vue';

import { useVbenDrawer, z } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cloneDeep, getPopupContainer } from '@vben/utils';

import { Select } from 'ant-design-vue';
import { omit } from 'lodash-es';

import { useVbenForm } from '#/adapter/form';
import { webhookAdd, webhookInfo, webhookUpdate } from '#/api/portal/webhook';
import { getDictOptions } from '#/utils/dict';
import { defaultFormValueGetter, useBeforeCloseDiff } from '#/utils/popup';

const emit = defineEmits<{ reload: [] }>();

const isUpdate = ref(false);
const title = computed(() => {
  return isUpdate.value ? $t('pages.common.edit') : $t('pages.common.add');
});

const [BasicForm, formApi] = useVbenForm({
  commonConfig: {
    labelWidth: 80,
    componentProps: {
      class: 'w-full',
    },
  },
  layout: 'vertical',
  schema: [
    {
      fieldName: 'webhookKeyId',
      label: 'webhookKeyId',
      component: 'Input',
      dependencies: {
        show: false,
        triggerFields: [''],
      },
    },
    {
      fieldName: 'endpoint',
      label: 'Endpoint',
      component: 'Input',
      componentProps: {
        placeholder: 'https://',
      },
      rules: z.string().regex(/^https:\/\//, '请输入正确的endpoint'),
      // 可校验http(s)://域名(英文)/ip地址/ip地址/端口
      // rules: z
      //   .string()
      //   .regex(
      //     /^(?:https:\/\/)?(?:([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}|((25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d))(?::[1-9]\d{0,4})?(?:\/[^\s?#]*)?(?:\?[^\s#]*)?(?:#\S*)?$/,
      //     $t('developer.endpointRequired'),
      //   ),
    },
    {
      fieldName: 'remark',
      label: $t('developer.remark'),
      component: 'Textarea',
    },
    {
      fieldName: 'eventType',
      label: $t('developer.eventType'),
      component: 'Select',
      defaultValue: [],
      componentProps: {
        // mode: 'multiple',
        // getPopupContainer,
        // options: getDictOptions(DictEnum.clink_webhook),
      },
    },
  ],
  showDefaultActions: false,
});

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    initializedGetter: defaultFormValueGetter(formApi),
    currentGetter: defaultFormValueGetter(formApi),
  },
);

const [BasicDrawer, drawerApi] = useVbenDrawer({
  onBeforeClose,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    const { id } = drawerApi.getData() as { id?: number | string };
    isUpdate.value = !!id;

    if (isUpdate.value && id) {
      const record = await webhookInfo(id as string);
      if (record.eventType) {
        record.eventType = record.eventType.split(',') as unknown as string;
      } else {
        record.eventType = [] as any;
      }

      await formApi.setValues(record);
    }
    await markInitialized();

    drawerApi.drawerLoading(false);
  },
});

async function handleConfirm() {
  try {
    drawerApi.lock(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = cloneDeep(await formApi.getValues());
    data.eventType = data.eventType.join(',');
    if (isUpdate.value) {
      await webhookUpdate(data);
    } else {
      // 新增默认为未激活状态
      data.status = 0;
      await webhookAdd(data);
    }
    resetInitialized();
    emit('reload');
    drawerApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    drawerApi.lock(false);
  }
}

async function handleClosed() {
  await formApi.resetForm();
  resetInitialized();
}

const VNodes = defineComponent({
  props: {
    nodes: {
      type: Object,
      required: true,
    },
  },
  render() {
    return this.nodes;
  },
});

// 事件类型options
const eventTypeOptions = getDictOptions(DictEnum.clink_webhook);
// 是否显示'选择全部'按钮
const showSelectAll = ref(false);

async function handleShowSelectAll() {
  const values = await formApi.getValues();
  const currentLength = values.eventType?.length ?? 0;
  const optionLength = eventTypeOptions.length;
  showSelectAll.value = currentLength !== optionLength;
}

/**
 * 选择全部options
 */
async function handleSelectAll(e: MouseEvent) {
  // 阻止默认事件 防止浮层被关闭
  e.preventDefault();
  formApi.setFieldValue(
    'eventType',
    eventTypeOptions.map((item) => item.value),
  );
  showSelectAll.value = false;
}
</script>

<template>
  <BasicDrawer :title="title" class="w-[550px]">
    <BasicForm>
      <!-- 在change和dropdown-visible-change事件都需要判断是否选中 -->
      <template #eventType="slotpProps">
        <Select
          v-bind="omit(slotpProps, 'onChange')"
          :get-popup-container="getPopupContainer"
          :options="eventTypeOptions"
          mode="multiple"
          :placeholder="$t('ui.formRules.selectRequired')"
          @change="handleShowSelectAll"
          @dropdown-visible-change="handleShowSelectAll"
        >
          <template #dropdownRender="{ menuNode }">
            <VNodes :nodes="menuNode" />
            <div v-if="showSelectAll" class="border-t py-2">
              <a-button @click="handleSelectAll">
                {{ $t('developer.selectAll') }}
              </a-button>
            </div>
          </template>
        </Select>
      </template>
    </BasicForm>
  </BasicDrawer>
</template>
