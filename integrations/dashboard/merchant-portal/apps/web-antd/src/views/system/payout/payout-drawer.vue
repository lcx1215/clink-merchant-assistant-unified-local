<script setup lang="ts">
import { useVbenDrawer } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { getPopupContainer } from '@vben/utils';

import { cloneDeep, omit } from 'lodash-es';

import { useVbenForm } from '#/adapter/form';
import { getChannelBanks, merchantAdminPayoutUpdate } from '#/api/payout';
import { requestClient } from '#/api/request';
import { dictDataInfo } from '#/api/system/dict/dict-data';
import { getDictOptions } from '#/utils/dict';
import { defaultFormValueGetter, useBeforeCloseDiff } from '#/utils/popup';

const emit = defineEmits<{ reload: [] }>();

function getCryptoOptions() {
  return requestClient.get<{ networkType: string; walletAddress: string }[]>(
    '/payout/order/transferWalletAddress',
  );
}
async function setupTransferWalletAddressOptions() {
  const resp = await getCryptoOptions();
  const options = resp.map((item) => {
    const mix = `${item.networkType} (${item.walletAddress})`;
    return { label: mix, value: mix };
  });
  formApi.updateSchema([
    { fieldName: 'transferWalletAddress', componentProps: { options } },
  ]);
}

const [BasicForm, formApi] = useVbenForm({
  schema: [
    {
      fieldName: 'payoutId',
      component: 'Input',
      dependencies: {
        triggerFields: [''],
        show: false,
      },
    },
    {
      fieldName: 'desc',
      component: 'Textarea',
      label: $t('balance.payoutEdit.description'),
      componentProps: {
        disabled: true,
      },
    },
    {
      fieldName: 'payoutStatus',
      component: 'Select',
      label: $t('balance.payoutEdit.status'),
      rules: 'selectRequired',
      componentProps: {
        options: getDictOptions(DictEnum.payout_order_status, true),
        getPopupContainer,
      },
    },
    {
      fieldName: 'failMessage',
      component: 'Textarea',
      label: $t('balance.payoutEdit.failMessage'),
      dependencies: {
        // 提现成功/处理中/未选中  不显示失败原因
        if: (model) => ![1, 2, null, undefined].includes(model.payoutStatus),
        triggerFields: ['payoutStatus'],
      },
      rules: 'required',
    },
    // 成功 需要填写的字段
    {
      component: 'Select',
      fieldName: 'channelBank',
      label: $t('balance.payout.paymentBank'),
      dependencies: {
        if: (model) => model?.payoutStatus === 2,
        triggerFields: ['payoutStatus'],
      },
      rules: 'selectRequired',
    },
    {
      fieldName: 'transferWalletAddress',
      component: 'Select',
      label: $t('balance.payout.paymentAddress'),
      componentProps: {
        options: [],
        getPopupContainer,
      },
      dependencies: {
        if: (model) => model?.payoutStatus === 2,
        triggerFields: ['payoutStatus'],
      },
      rules: 'selectRequired',
    },
    {
      component: 'Input',
      fieldName: 'channelOrderId',
      label: $t('balance.payout.paymentNo'),
      dependencies: {
        if: (model) => model?.payoutStatus === 2,
        triggerFields: ['payoutStatus'],
      },
      rules: 'required',
    },
  ],
  showDefaultActions: false,
  layout: 'vertical',
  commonConfig: {
    labelWidth: 100,
    componentProps: {
      class: 'w-full',
      allowClear: true,
    },
  },
});

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    initializedGetter: defaultFormValueGetter(formApi),
    currentGetter: defaultFormValueGetter(formApi),
  },
);

function statusEnableApi(payoutStatus: number) {
  return requestClient.get<number[]>(
    `/payout/order/nextStatus?status=${payoutStatus}`,
  );
}

/**
 * 过滤可显示的状态
 * @param payoutStatus 状态
 */
async function setupStatusFilter(payoutStatus: number) {
  const [dictResp, enableStatus] = await Promise.all([
    dictDataInfo(DictEnum.payout_order_status),
    statusEnableApi(payoutStatus),
  ]);
  // 是否终态 审核未通过 提现失败
  const isFinal = [3, 5].includes(payoutStatus);
  const options = dictResp
    .filter((item) => {
      // 终态返回所有的option 需要回显
      if (isFinal) {
        return true;
      }
      return enableStatus.includes(Number(item.dictValue));
    })
    .map((item) => ({
      label: item.dictLabel,
      value: Number(item.dictValue),
    }));
  formApi.updateSchema([
    {
      fieldName: 'payoutStatus',
      componentProps: { options, disabled: isFinal },
    },
  ]);
  if (isFinal) {
    formApi.setFieldValue('payoutStatus', payoutStatus);
  } else {
    await formApi.setFieldValue('payoutStatus', undefined);
  }
  /**
   * 取消status的赋值 会触发校验
   * 放在宏队列清理
   */
  setTimeout(async () => {
    await formApi.resetValidate();
  });
}

async function setupBankOptions() {
  const resp = await getChannelBanks();
  const options = resp.map((item) => ({
    label: item.code,
    value: item.code,
  }));
  formApi.updateSchema([
    { fieldName: 'channelBank', componentProps: { options } },
  ]);
}

const [BasicDrawer, drawerApi] = useVbenDrawer({
  title: $t('pages.common.edit'),
  onBeforeClose,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    const { record } = drawerApi.getData() as { record?: any };

    formApi.updateSchema([
      {
        fieldName: 'transferWalletAddress',
        dependencies: {
          if: (model) =>
            record.accountType === 'CRYPTO' && model.payoutStatus === 2,
          triggerFields: ['payoutStatus'],
        },
      },
    ]);

    await formApi.setValues(omit(record, ['payoutStatus']));
    await Promise.all([
      setupStatusFilter(record.payoutStatus),
      setupBankOptions(),
      setupTransferWalletAddressOptions(),
    ]);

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
    const requestData = omit(data, ['desc']);
    await merchantAdminPayoutUpdate(requestData);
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
</script>

<template>
  <BasicDrawer>
    <BasicForm />
  </BasicDrawer>
</template>
