<script setup lang="ts">
import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { Alert, Input, Select } from 'ant-design-vue';
import { cloneDeep, omit, pick } from 'lodash-es';

import { useVbenForm } from '#/adapter/form';
import { bankAccountAdd, bankAccountUpdate, bankCardInfo } from '#/api/payout';
import { getBankOptions } from '#/api/tool/bank';
import { defaultFormValueGetter, useBeforeCloseDiff } from '#/utils/popup';

import { modalSchema } from './data';

const emit = defineEmits<{ reload: [] }>();

const isUpdate = ref(false);
const title = computed(() => {
  return isUpdate.value
    ? $t('pages.common.edit')
    : $t('balance.addPayoutAccount.title');
});

const [BasicForm, formApi] = useVbenForm({
  commonConfig: {
    componentProps: {
      class: 'w-full',
    },
  },
  layout: 'vertical',
  schema: modalSchema(() => formApi),
  showDefaultActions: false,
});

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    initializedGetter: defaultFormValueGetter(formApi),
    currentGetter: defaultFormValueGetter(formApi),
  },
);

const [BasicModal, modalApi] = useVbenModal({
  class: '',
  fullscreenButton: false,
  onBeforeClose,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const { record } = modalApi.getData() as { record?: any };
    isUpdate.value = !!record;

    if (isUpdate.value && record) {
      const resp = await bankCardInfo(record.merchantSettlementId);
      await formApi.setValues(resp);
    }
    await setupHkSelectOptions();
    await markInitialized();

    modalApi.modalLoading(false);
  },
});

async function setupHkSelectOptions() {
  const resp = await getBankOptions('HK');
  const options = resp.map((item) => ({
    label: item.bankName,
    value: item.bankCode,
  }));
  formApi.updateSchema([
    { fieldName: 'bankCode', componentProps: { options } },
  ]);
}

async function handleConfirm() {
  try {
    modalApi.lock(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    let data = cloneDeep(await formApi.getValues());

    // 需要去除特定字段
    switch (data.countryCode) {
      case 'HK': {
        // 去除 routingNumber US专用字段
        data = omit(data, ['routingNumber']);
        break;
      }
      case 'US': {
        // 去除银行 支行（香港专用字段）
        data = omit(data, ['bankCode', 'branchCode']);
        break;
      }
    }
    // 前端专用字段 校验使用 实际提交不需要
    Reflect.deleteProperty(data, 'confirmAccount');

    console.log(data);
    // 处理数据
    if (data.accountType === 'CRYPTO') {
      data = pick(data, [
        'accountType',
        'networkType',
        'accountNo',
        'accountName',
        'merchantSettlementId',
      ]);
      // 写死 CRYPTO
      data.currency = 'CRYPTO';
    } else {
      // 写死 USD
      data.currency = 'USD';
    }

    // eslint-disable-next-line unicorn/prefer-ternary
    if (isUpdate.value) {
      // 更新
      await bankAccountUpdate(data);
    } else {
      // 添加
      await bankAccountAdd(data);
    }

    resetInitialized();
    emit('reload');
    modalApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.lock(false);
  }
}

async function handleClosed() {
  await formApi.resetForm();
  resetInitialized();
}
</script>

<template>
  <BasicModal class="add-bank-modal" :title="title">
    <div class="flex flex-col">
      <BasicForm>
        <template #currency="slotProps">
          <div class="flex w-full flex-col gap-3">
            <Select
              v-bind="slotProps"
              :placeholder="$t('ui.formRules.selectRequired')"
              class="w-full"
            />
            <Alert
              v-if="formApi?.form?.values?.currency"
              :show-icon="true"
              :message="
                $t('balance.addBankAccountTip', {
                  currency: formApi.form.values.currency,
                })
              "
            />
          </div>
        </template>

        <template #accountHolder="slotProps">
          <div class="flex w-full flex-col gap-[2px]">
            <Input
              v-bind="slotProps"
              :placeholder="
                $t('balance.addPayoutAccount.accountHolderPlaceholder')
              "
            />
            <div class="text-[12px] leading-[17px] text-[#8A8F9E]">
              {{ $t('balance.addPayoutAccount.accountHolderTip') }}
            </div>
          </div>
        </template>

        <template #branchCode="slotProps">
          <div class="flex w-full flex-col gap-[4px]">
            <Input
              v-bind="slotProps"
              :placeholder="
                $t('balance.addPayoutAccount.branchCodePlaceholder')
              "
            />
            <div class="flex items-center gap-[8px] text-[12px] leading-[17px]">
              <span class="text-[#8A8F9E]">
                {{ $t('balance.addPayoutAccount.branchSupportTip') }}
              </span>
              <a
                class="text-primary flex cursor-pointer items-center"
                href="https://www.clinkbill.com/contact"
                target="_blank"
              >
                {{ $t('balance.contactSupport') }}
              </a>
            </div>
          </div>
        </template>
      </BasicForm>

      <Alert
        :show-icon="true"
        :message="
          $t('balance.verificationRequired', {
            type:
              formApi.form?.values?.accountType === 'CRYPTO'
                ? $t('balance.cryptoAddress')
                : $t('balance.payout.bankAccount'),
          })
        "
        :description="
          $t('balance.verificationRequiredTip', {
            type:
              formApi.form?.values?.accountType === 'CRYPTO'
                ? $t('balance.cryptoAddress')
                : $t('balance.payout.bankAccount'),
          })
        "
        type="warning"
      />
    </div>
  </BasicModal>
</template>

<style lang="scss">
.add-bank-modal {
  div[role='alert'].ant-alert-info {
    background-color: #e6f4ff;
    border: 1px solid #91caff;

    .ant-alert-icon {
      color: #1677ff;
    }
  }

  div[role='alert'].ant-alert-with-description {
    padding-block: 8px;
    padding-inline: 8px;
  }

  /**
  footer如果不固定高度 hover会向下移动?
  */
  .flex.gap-x-2.flex-row.items-center.justify-end.p-2.border-t {
    height: 50px;
  }
}
</style>
