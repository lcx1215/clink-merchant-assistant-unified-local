<script setup lang="ts">
import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { cloneDeep } from '@vben/utils';

import { Textarea } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import {
  emailTemplateAdd,
  emailTemplateInfo,
  emailTemplateUpdate,
} from '#/api/tool/mail-template';
import { defaultFormValueGetter, useBeforeCloseDiff } from '#/utils/popup';

import { drawerSchema } from './data';

const emit = defineEmits<{ reload: [] }>();

const isUpdate = ref(false);
const title = computed(() => {
  return isUpdate.value ? $t('pages.common.edit') : $t('pages.common.add');
});

const [BasicForm, formApi] = useVbenForm({
  commonConfig: {
    componentProps: {
      class: 'w-full',
    },
  },
  layout: 'vertical',
  schema: drawerSchema(),
  showDefaultActions: false,
  wrapperClass: 'grid-cols-1',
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
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    const { id } = drawerApi.getData() as { id?: string };
    isUpdate.value = !!id;

    if (isUpdate.value && id) {
      const record = await emailTemplateInfo(id);
      await formApi.setValues(record);
    }
    setDisabledTitle(isUpdate.value);
    await markInitialized();

    drawerApi.drawerLoading(false);
  },
});

function setDisabledTitle(disabled: boolean) {
  formApi.updateSchema([
    {
      fieldName: 'templateName',
      componentProps: {
        disabled,
      },
    },
  ]);
}

async function handleConfirm() {
  try {
    drawerApi.lock(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = cloneDeep(await formApi.getValues());
    await (isUpdate.value ? emailTemplateUpdate(data) : emailTemplateAdd(data));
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

// function handlePreview(html: string) {
//   Modal.info({
//     title: '预览',
//     width: '800px',
//     content: () => h('div', { class: 'w-full h-full', innerHTML: html }),
//   });
// }
</script>

<template>
  <BasicDrawer :title="title" class="w-[600px]">
    <BasicForm>
      <template #htmlTemplate="slotProps">
        <div class="flex w-full flex-col gap-2">
          <Textarea v-bind="slotProps" />
          <!-- <a-button @click="handlePreview(formApi.form.values.htmlTemplate)">
            预览
          </a-button> -->
        </div>
      </template>
    </BasicForm>
  </BasicDrawer>
</template>
