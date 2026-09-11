<script setup lang="ts">
import type { BankListData } from '#/api/payout/model';

import { shallowRef } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { cn } from '@vben/utils';

import { Alert, Empty, Tag, Tooltip } from 'ant-design-vue';

import { merchantBankAccountList } from '#/api/payout';
import CryptoImage from '#/assets/payment-type/crypto-currency.svg';
import { DictTag } from '#/components/dict';
import { getDictOptions } from '#/utils/dict';

import addBankModal from '../payouts/add-bank-modal.vue';

const bankList = shallowRef<BankListData[]>([]);
const loading = shallowRef(false);
async function loadData() {
  modalApi.modalLoading(true);
  loading.value = true;

  const resp = await merchantBankAccountList();
  bankList.value = resp;

  modalApi.modalLoading(false);
  loading.value = false;
}

const [BasicModal, modalApi] = useVbenModal({
  fullscreenButton: false,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }
    await loadData();
  },
  onClosed() {
    bankList.value = [];
    loading.value = false;
  },
});

const [AddBankModal, addBankModalApi] = useVbenModal({
  connectedComponent: addBankModal,
});
function handleOpenAddBankModal() {
  addBankModalApi.setData({}).open();
}

function handleBankEdit(record: BankListData) {
  addBankModalApi.setData({ record }).open();
}

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;

const statusOptions = getDictOptions(
  DictEnum.merchant_settlement_account_status,
);

const cryptoOptions = getDictOptions(DictEnum.payout_crypto_network_type);
function valueToLabel(value: string) {
  return cryptoOptions.find((item) => item.value === value)?.label || value;
}
</script>

<template>
  <BasicModal class="w-[600px]" :title="$t('balance.bankAccountManagement')">
    <div v-if="bankList.length > 0" class="flex flex-col gap-4">
      <div
        v-for="item in bankList"
        :key="item.merchantSettlementId"
        class="flex flex-col gap-4"
        :class="
          cn(
            'hover:border-primary hover:shadow-accent/20 group rounded-lg border p-4 transition-all hover:shadow-sm',
          )
        "
      >
        <div class="flex items-center justify-between">
          <!-- 银行卡交互  -->
          <div
            v-if="item.accountType === 'BANK'"
            class="flex items-center gap-4"
          >
            <div
              class="flex size-12 items-center justify-center rounded-full bg-gray-100 dark:bg-neutral-800"
            >
              <span
                class="icon-[ri--bank-line] text-primary size-6 border"
              ></span>
            </div>

            <div class="flex w-[260px] flex-col gap-1">
              <div class="flex items-center gap-2">
                <Tooltip :title="item.bankName ?? 'Your bank account'">
                  <span
                    :class="
                      cn(
                        'text-base font-medium',
                        'overflow-hidden text-ellipsis whitespace-nowrap',
                      )
                    "
                  >
                    {{ item.bankName ?? 'Your bank account' }}
                  </span>
                </Tooltip>
                <Tag class="mr-0">{{ item.currency }}</Tag>
              </div>

              <span class="flex items-center gap-1 text-sm text-gray-500">
                {{ item.accountNo }}
              </span>
            </div>
          </div>

          <!-- 虚拟币交互  -->
          <div
            v-if="item.accountType === 'CRYPTO'"
            class="flex items-center gap-4"
          >
            <img :src="CryptoImage" class="size-12" />

            <div class="flex flex-col gap-1">
              <div class="flex items-center gap-2">
                <span class="text-base font-medium">
                  {{ item.accountName }}
                </span>
                <Tag class="mr-0">{{ item.currency }}</Tag>
              </div>

              <span
                class="flex flex-wrap items-center gap-1 text-sm text-gray-500"
              >
                <span>
                  {{ valueToLabel(item.networkType) }}
                </span>
                {{ item.accountNo }}
              </span>
            </div>
          </div>

          <div class="flex items-center">
            <DictTag :dicts="statusOptions" :value="item.status" />
            <a-button type="link" @click="handleBankEdit(item)">
              {{ $t('pages.common.edit') }}
            </a-button>
          </div>
        </div>
        <Alert
          v-if="item.status === '2'"
          type="error"
          :show-icon="true"
          :message="item.reviewFailMessage"
        />
      </div>
    </div>
    <Empty v-else :image="simpleImage" />

    <template #footer>
      <div class="flex w-full items-center justify-between">
        <a-button
          :disabled="bankList.length >= 5 || loading"
          type="primary"
          @click="handleOpenAddBankModal"
        >
          {{ $t('balance.addPayoutAccount.title') }}
        </a-button>

        <a-button @click="modalApi.close()">
          {{ $t('balance.cancel.cancelButton') }}
        </a-button>
      </div>
    </template>

    <AddBankModal @reload="loadData" />
  </BasicModal>
</template>

<style scoped lang="scss">
:deep(.ant-alert) {
  padding: 6px 12px;
}
</style>
