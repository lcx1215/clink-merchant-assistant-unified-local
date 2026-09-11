<script setup lang="ts">
import type { BillingAddressField } from './billing-address';

import type { BillingAddressJson } from '#/api/system/balance/billing/model';

import { computed } from 'vue';

import { $t } from '@vben/locales';

import { Input, Select } from 'ant-design-vue';

import { countryOptionsWithFlag } from '#/utils/country';
import { needSelectRegionOptionsMap } from '#/utils/region';

import AddressAutocomplete from './address-autocomplete.vue';
import {
  applyBillingAddressSuggestion,
  createBillingAddress,
  requiresDetailedAddress,
  sanitizePostalCode,
} from './billing-address';

const props = withDefaults(
  defineProps<{
    connected?: boolean;
    disabled?: boolean;
    errors?: Partial<Record<BillingAddressField, string>>;
    modelValue: BillingAddressJson;
  }>(),
  { connected: false, disabled: false, errors: () => ({}) },
);

const emit = defineEmits<{
  fieldChange: [field: 'all' | BillingAddressField];
  'update:modelValue': [value: BillingAddressJson];
}>();

const countryOptions = countryOptionsWithFlag();
const showDetailedAddress = computed(() =>
  requiresDetailedAddress(props.modelValue),
);
const regionOptions = computed(() => {
  const country = props.modelValue
    .country as keyof typeof needSelectRegionOptionsMap;
  return needSelectRegionOptionsMap[country] ?? [];
});
const useRegionSelect = computed(() => regionOptions.value.length > 0);

function updateField(field: keyof BillingAddressJson, value: unknown) {
  emit('update:modelValue', {
    ...createBillingAddress(props.modelValue),
    [field]: typeof value === 'string' ? value : '',
  });
  if (field !== 'state' && field !== 'status' && field !== 'line2') {
    emit('fieldChange', field);
  }
}

function handleCountryChange(value: unknown) {
  emit(
    'update:modelValue',
    createBillingAddress({ country: typeof value === 'string' ? value : '' }),
  );
  emit('fieldChange', 'all');
}

function handleAddressSelect(value: BillingAddressJson) {
  emit(
    'update:modelValue',
    applyBillingAddressSuggestion(props.modelValue, value, props.connected),
  );
  emit('fieldChange', 'all');
}

function handlePostalCodeInput(value: unknown) {
  const postalCode = typeof value === 'string' ? value : '';
  updateField(
    'postalCode',
    props.connected ? sanitizePostalCode(postalCode) : postalCode,
  );
}
</script>

<template>
  <div
    class="billing-address-fields flex flex-col"
    :class="connected ? 'billing-address-fields--connected gap-0' : 'gap-2'"
  >
    <div>
      <Select
        :value="modelValue.country || undefined"
        class="w-full"
        :class="{
          'billing-address-country-select': connected && showDetailedAddress,
        }"
        :disabled="disabled"
        :options="countryOptions"
        :field-names="{ label: 'labelWithFlag' }"
        :get-popup-container="(node) => node.parentNode"
        :placeholder="$t('balance.monthlyBills.payment.addressForm.country')"
        :status="errors.country ? 'error' : undefined"
        option-filter-prop="label"
        show-search
        allow-clear
        @change="handleCountryChange"
      />
      <div v-if="errors.country" class="mt-1 text-xs text-[#ff4d4f]">
        {{ errors.country }}
      </div>
    </div>

    <template v-if="showDetailedAddress">
      <div :class="{ '-mt-px': connected }">
        <AddressAutocomplete
          class="billing-address-line1 w-full"
          :model-value="modelValue.line1"
          :country="modelValue.country"
          :disabled="disabled"
          :placeholder="$t('balance.monthlyBills.payment.addressForm.line1')"
          :status="errors.line1 ? 'error' : undefined"
          @update:model-value="updateField('line1', $event)"
          @select="handleAddressSelect"
        />
        <div v-if="errors.line1" class="mt-1 text-xs text-[#ff4d4f]">
          {{ errors.line1 }}
        </div>
      </div>
      <div :class="{ '-mt-px': connected }">
        <Input
          :value="modelValue.line2"
          :class="{ '!rounded-none': connected }"
          :disabled="disabled"
          :placeholder="$t('balance.monthlyBills.payment.addressForm.line2')"
          allow-clear
          @update:value="updateField('line2', $event)"
        />
      </div>

      <template v-if="connected">
        <div class="-mt-px grid grid-cols-2">
          <div>
            <Input
              :value="modelValue.city"
              class="!rounded-none"
              :disabled="disabled"
              :placeholder="$t('balance.monthlyBills.payment.addressForm.city')"
              :status="errors.city ? 'error' : undefined"
              allow-clear
              @update:value="updateField('city', $event)"
            />
            <div v-if="errors.city" class="mt-1 text-xs text-[#ff4d4f]">
              {{ errors.city }}
            </div>
          </div>
          <div class="-ml-px">
            <Input
              :value="modelValue.postalCode"
              class="!rounded-none"
              :disabled="disabled"
              :placeholder="
                $t('balance.monthlyBills.payment.addressForm.postalCode')
              "
              :status="errors.postalCode ? 'error' : undefined"
              allow-clear
              @update:value="handlePostalCodeInput"
            />
            <div v-if="errors.postalCode" class="mt-1 text-xs text-[#ff4d4f]">
              {{ errors.postalCode }}
            </div>
          </div>
        </div>
        <div class="-mt-px">
          <Select
            v-if="useRegionSelect"
            :value="modelValue.region"
            class="billing-address-region-select w-full"
            :disabled="disabled"
            :options="regionOptions"
            :get-popup-container="(node) => node.parentNode"
            :placeholder="$t('balance.monthlyBills.payment.addressForm.region')"
            :status="errors.region ? 'error' : undefined"
            option-filter-prop="label"
            show-search
            allow-clear
            @change="updateField('region', $event)"
          />
          <Input
            v-else
            :value="modelValue.region"
            class="!rounded-t-none"
            :disabled="disabled"
            :placeholder="$t('balance.monthlyBills.payment.addressForm.region')"
            :status="errors.region ? 'error' : undefined"
            allow-clear
            @update:value="updateField('region', $event)"
          />
          <div v-if="errors.region" class="mt-1 text-xs text-[#ff4d4f]">
            {{ errors.region }}
          </div>
        </div>
      </template>

      <template v-else>
        <div class="grid grid-cols-2 gap-2">
          <div>
            <Input
              :value="modelValue.city"
              :disabled="disabled"
              :placeholder="$t('balance.monthlyBills.payment.addressForm.city')"
              :status="errors.city ? 'error' : undefined"
              allow-clear
              @update:value="updateField('city', $event)"
            />
            <div v-if="errors.city" class="mt-1 text-xs text-[#ff4d4f]">
              {{ errors.city }}
            </div>
          </div>
          <div>
            <Select
              v-if="useRegionSelect"
              :value="modelValue.region"
              class="w-full"
              :disabled="disabled"
              :options="regionOptions"
              :get-popup-container="(node) => node.parentNode"
              :placeholder="
                $t('balance.monthlyBills.payment.addressForm.region')
              "
              :status="errors.region ? 'error' : undefined"
              option-filter-prop="label"
              show-search
              allow-clear
              @change="updateField('region', $event)"
            />
            <Input
              v-else
              :value="modelValue.region"
              :disabled="disabled"
              :placeholder="
                $t('balance.monthlyBills.payment.addressForm.region')
              "
              :status="errors.region ? 'error' : undefined"
              allow-clear
              @update:value="updateField('region', $event)"
            />
            <div v-if="errors.region" class="mt-1 text-xs text-[#ff4d4f]">
              {{ errors.region }}
            </div>
          </div>
        </div>
        <div>
          <Input
            :value="modelValue.postalCode"
            :disabled="disabled"
            :maxlength="10"
            :placeholder="
              $t('balance.monthlyBills.payment.addressForm.postalCode')
            "
            :status="errors.postalCode ? 'error' : undefined"
            allow-clear
            @update:value="handlePostalCodeInput"
          />
          <div v-if="errors.postalCode" class="mt-1 text-xs text-[#ff4d4f]">
            {{ errors.postalCode }}
          </div>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.billing-address-fields--connected
  :deep(.billing-address-country-select .ant-select-selector) {
  border-bottom-right-radius: 0 !important;
  border-bottom-left-radius: 0 !important;
}

.billing-address-fields--connected :deep(.billing-address-line1 .ant-input) {
  border-radius: 0 !important;
}

.billing-address-fields--connected
  :deep(.billing-address-region-select .ant-select-selector) {
  border-top-left-radius: 0 !important;
  border-top-right-radius: 0 !important;
}
</style>
