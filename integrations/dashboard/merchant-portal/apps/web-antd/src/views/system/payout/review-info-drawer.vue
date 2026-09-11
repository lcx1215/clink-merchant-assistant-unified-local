<script setup lang="ts">
import type { BankListData } from '#/api/payout/model';
import type { BankOptions } from '#/api/tool/bank/model';

import { computed, onMounted, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { Descriptions, DescriptionsItem, Skeleton } from 'ant-design-vue';

import { bankCardInfo } from '#/api/payout';
import { getBankOptions } from '#/api/tool/bank';
import { flagUrl } from '#/utils/country';

const bank = ref<BankListData | null>(null);
const [BasicDrawer, drawerApi] = useVbenDrawer({
  title: 'Info',
  footer: false,
  onClosed: () => {
    bank.value = null;
  },
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }
    const { id } = drawerApi.getData() as { id: string };
    const resp = await bankCardInfo(id);
    bank.value = resp;
  },
});

const hkBankOptions = ref<BankOptions[]>([]);
onMounted(async () => {
  const resp = await getBankOptions('HK');
  hkBankOptions.value = resp;
});

function bankCodeToName(bankCode: string) {
  return (
    hkBankOptions.value.find((item) => item.bankCode === bankCode)?.bankName ??
    bankCode
  );
}

const isCrypto = computed(() => {
  if (!bank.value) {
    return false;
  }
  return (
    bank.value.accountType === 'CRYPTO' ||
    bank.value.accountType === '2' ||
    !bank.value.countryCode
  );
});
</script>

<template>
  <BasicDrawer>
    <Descriptions
      :label-style="{ width: '150px' }"
      size="small"
      bordered
      :column="1"
      v-if="bank"
    >
      <DescriptionsItem label="ID">
        {{ bank.merchantSettlementId }}
      </DescriptionsItem>

      <!-- Account Holder / Name -->
      <DescriptionsItem
        :label="
          isCrypto
            ? $t('balance.addressNickname')
            : $t('balance.bank.cardHolder')
        "
      >
        {{ isCrypto ? bank.accountName : bank.accountHolder }}
      </DescriptionsItem>

      <!-- Account Number / Address -->
      <DescriptionsItem
        :label="
          isCrypto ? $t('balance.cryptoAddress') : $t('balance.bank.cardNumber')
        "
      >
        {{ bank.accountNo }}
      </DescriptionsItem>

      <!-- Country / Network -->
      <DescriptionsItem
        :label="
          isCrypto ? $t('balance.networkType') : $t('balance.bank.countryCode')
        "
      >
        <div v-if="isCrypto">
          {{ bank.networkType }}
        </div>
        <div v-else class="flex items-center gap-2">
          {{ bank.countryCode }}
          <img class="size-5" :src="`${flagUrl(bank.countryCode)}`" />
        </div>
      </DescriptionsItem>

      <DescriptionsItem :label="$t('balance.bank.currency')">
        {{ bank.currency }}
      </DescriptionsItem>

      <template v-if="!isCrypto">
        <DescriptionsItem
          v-if="bank.countryCode === 'US'"
          :label="$t('balance.bank.routingNumber')"
        >
          {{ bank.routingNumber }}
        </DescriptionsItem>

        <template v-if="bank.countryCode === 'HK'">
          <DescriptionsItem :label="$t('balance.bank.bankName')">
            {{ bankCodeToName(bank.bankCode) }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('balance.bank.branchName')">
            {{ bank.branchCode }}
          </DescriptionsItem>
        </template>
      </template>

      <DescriptionsItem :label="$t('balance.bank.createTime')">
        {{ bank.createTime }}
      </DescriptionsItem>
    </Descriptions>
    <Skeleton v-else active />
  </BasicDrawer>
</template>
