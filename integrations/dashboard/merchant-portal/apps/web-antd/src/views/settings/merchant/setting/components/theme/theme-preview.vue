<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{
  buttonBackground: string;
  buttonTextColor: string;
  cardRadius: number;
  globalRadius: number;
  pageBackground: string;
  textColor: string;
  themeColor: string;
  useCustomButtonStyle: boolean;
}>();

const btnStyle = computed(() => ({
  background: props.useCustomButtonStyle
    ? props.buttonBackground
    : props.themeColor,
  borderRadius: `${props.globalRadius}px`,
  color: props.useCustomButtonStyle ? props.buttonTextColor : '#FFFFFF',
  height: '45px',
}));

const paymentCardStyle = computed(() => ({
  borderRadius: `${props.cardRadius}px`,
  boxShadow: `0 0 0 1px #e0e0e0, 0 2px 4px 0 rgba(0,0,0,0.07), 0 1px 1.5px 0 rgba(0,0,0,0.05)`,
}));

const inputStyle = computed(() => ({
  borderRadius: `${props.globalRadius}px`,
}));

const placeholderTextStyle = computed(() => ({
  color: `rgb(from ${props.textColor} r g b / 0.28)`,
}));

const secondaryTextStyle = computed(() => ({
  color: `rgb(from ${props.textColor} r g b / 0.74)`,
}));

const currencySelectedStyle = computed(() => ({
  borderColor: props.themeColor,
  borderRadius: `${props.globalRadius}px`,
  backgroundColor: `${props.themeColor}10`,
}));

const currencyDefaultStyle = computed(() => ({
  borderRadius: `${props.globalRadius}px`,
}));
</script>

<template>
  <div
    class="mx-auto flex min-h-[600px] w-fit overflow-hidden"
    :style="{ background: pageBackground }"
  >
    <!-- Left - Product info -->
    <div class="flex w-[380px] shrink-0 flex-col px-[32px] pt-[48px]">
      <!-- Merchant Logo -->
      <div class="mb-[32px] flex items-center gap-[8px]">
        <div
          class="flex h-[24px] w-[24px] items-center justify-center bg-gray-200 text-[10px] font-bold text-gray-500"
          :style="{ borderRadius: `${globalRadius}px` }"
        >
          M
        </div>
        <span class="text-[14px] font-medium" :style="{ color: textColor }">
          Merchant
        </span>
      </div>

      <!-- Currency selection -->
      <div class="mb-[8px] text-[12px]" :style="secondaryTextStyle">
        Select a currency
      </div>
      <div class="mb-[8px] grid grid-cols-2 gap-[12px]">
        <div
          class="flex cursor-pointer items-center gap-[8px] border border-gray-200 px-[12px] py-[12px] text-[14px] transition-all"
          :style="currencyDefaultStyle"
        >
          <span
            class="inline-block h-[20px] w-[26px] rounded-[2px] border border-gray-200 bg-blue-100 text-center text-[10px] leading-[20px]"
          >
            🇺🇸
          </span>
          <span class="text-[14px]" :style="{ color: textColor }">
            $14.08
          </span>
        </div>
        <div
          class="flex cursor-pointer items-center gap-[8px] border-2 px-[12px] py-[12px] text-[14px] font-medium shadow-sm transition-all"
          :style="currencySelectedStyle"
        >
          <span
            class="inline-block h-[20px] w-[26px] rounded-[2px] border border-gray-200 bg-red-50 text-center text-[10px] leading-[20px]"
          >
            🇬🇧
          </span>
          <span class="text-[14px] font-medium" :style="{ color: textColor }">
            £9.99
          </span>
        </div>
      </div>
      <div
        class="mb-[24px] text-[12px] leading-[17px]"
        :style="secondaryTextStyle"
      >
        Your bank's exchange rate and fees may apply
      </div>

      <!-- Product -->
      <div
        class="flex items-center justify-between border-t border-gray-200 py-[16px]"
      >
        <div class="flex items-center gap-[12px]">
          <div class="h-[42px] w-[42px] rounded-[4px] bg-gray-200"></div>
          <span class="text-[14px]" :style="{ color: textColor }">
            Product
          </span>
        </div>
        <span class="text-[14px]" :style="{ color: textColor }">£9.99</span>
      </div>

      <!-- Subtotal -->
      <div class="border-t border-gray-200 py-[16px]">
        <div class="mb-[12px] flex justify-between text-[14px]">
          <span :style="secondaryTextStyle">Subtotal</span>
          <span :style="{ color: textColor }">£9.99</span>
        </div>
        <div class="mb-[16px]">
          <input
            class="w-full border border-gray-200 bg-white px-[8px] py-[4px] text-[12px] outline-none"
            :style="{ ...inputStyle, ...placeholderTextStyle }"
            placeholder="Add promotion code"
            disabled
          />
        </div>
      </div>

      <!-- Due today -->
      <div class="border-t border-gray-200 pt-[16px]">
        <div class="flex justify-between">
          <span class="text-[14px] font-semibold" :style="{ color: textColor }">
            Due today
          </span>
          <span class="text-[14px] font-semibold" :style="{ color: textColor }">
            £9.99
          </span>
        </div>
      </div>
    </div>

    <!-- Divider -->
    <div class="w-[1px] bg-[#eee]"></div>

    <!-- Right - Payment details -->
    <div
      class="flex w-[380px] shrink-0 flex-col px-[32px] pt-[48px]"
      :style="{ background: pageBackground }"
    >
      <h3
        class="mb-[24px] text-[16px] font-medium"
        :style="{ color: textColor }"
      >
        Payment details
      </h3>

      <!-- Email -->
      <div class="mb-[24px]">
        <div class="mb-[4px] text-[14px]" :style="secondaryTextStyle">
          Email
        </div>
        <input
          class="h-[40px] w-full border border-gray-200 bg-white px-[12px] text-[14px] outline-none"
          :style="{ ...inputStyle, ...secondaryTextStyle }"
          value="elements@clinkbill.com"
          disabled
        />
      </div>

      <!-- Payment method panel -->
      <div class="mb-[24px]">
        <div class="mb-[8px] text-[14px]" :style="secondaryTextStyle">
          Payment method
        </div>
        <div class="overflow-hidden" :style="paymentCardStyle">
          <div class="rounded-[6px] bg-white">
            <!-- Existing card: Visa 3184 -->
            <div class="flex items-center gap-[8px] px-[16px] py-[12px]">
              <div
                class="h-[16px] w-[16px] rounded-full border-2 border-gray-300"
              ></div>
              <div class="flex w-[42px] justify-center">
                <span
                  class="rounded-[3px] bg-[#1a1f71] px-[6px] py-[2px] text-[10px] font-bold text-white"
                >
                  VISA
                </span>
              </div>
              <span
                class="text-[14px] font-medium"
                :style="{ color: textColor }"
              >
                Visa
              </span>
              <span class="text-[14px]" :style="{ color: textColor }">
                •••• 3184
              </span>
            </div>

            <!-- Existing card: Visa 4242 -->
            <div
              class="flex items-center gap-[8px] border-t border-gray-100 px-[16px] py-[12px]"
            >
              <div
                class="h-[16px] w-[16px] rounded-full border-2 border-gray-300"
              ></div>
              <div class="flex w-[42px] justify-center">
                <span
                  class="rounded-[3px] bg-[#1a1f71] px-[6px] py-[2px] text-[10px] font-bold text-white"
                >
                  VISA
                </span>
              </div>
              <span
                class="text-[14px] font-medium"
                :style="{ color: textColor }"
              >
                Visa
              </span>
              <span class="text-[14px]" :style="{ color: textColor }">
                •••• 4242
              </span>
            </div>

            <!-- Add new card (selected) -->
            <div
              class="flex items-center gap-[8px] border-t border-gray-100 px-[16px] py-[12px]"
            >
              <div
                class="flex h-[16px] w-[16px] items-center justify-center rounded-full"
                :style="{ background: themeColor }"
              >
                <div class="h-[6px] w-[6px] rounded-full bg-white"></div>
              </div>
              <div class="flex w-[42px] justify-center">
                <div class="h-[20px] w-[32px] rounded-[3px] bg-gray-200"></div>
              </div>
              <span
                class="text-[14px] font-medium"
                :style="{ color: textColor }"
              >
                Add new card
              </span>
            </div>

            <!-- Card form (expanded below add new card) -->
            <div class="px-[16px] pb-[16px]">
              <!-- Card information -->
              <div class="mb-[16px]">
                <div class="mb-[4px] text-[14px]" :style="secondaryTextStyle">
                  Card information
                </div>
                <div
                  class="overflow-hidden border border-gray-200"
                  :style="inputStyle"
                >
                  <input
                    class="h-[40px] w-full border-b border-gray-200 px-[12px] text-[14px] outline-none"
                    :style="placeholderTextStyle"
                    placeholder="1234 1234 1234 1234"
                    readonly
                  />
                  <div class="flex">
                    <input
                      class="h-[40px] w-1/2 border-r border-gray-200 px-[12px] text-[14px] outline-none"
                      :style="placeholderTextStyle"
                      placeholder="MM / YY"
                      readonly
                    />
                    <input
                      class="h-[40px] w-1/2 px-[12px] text-[14px] outline-none"
                      :style="placeholderTextStyle"
                      placeholder="CVV"
                      readonly
                    />
                  </div>
                </div>
              </div>

              <!-- Cardholder name -->
              <div class="mb-[16px]">
                <div class="mb-[4px] text-[14px]" :style="secondaryTextStyle">
                  Cardholder name
                </div>
                <input
                  class="h-[40px] w-full border border-gray-200 bg-white px-[12px] text-[14px] outline-none"
                  :style="{ ...inputStyle, ...placeholderTextStyle }"
                  placeholder="Cardholder name"
                  disabled
                />
              </div>

              <!-- Billing address -->
              <div>
                <div class="mb-[4px] text-[14px]" :style="secondaryTextStyle">
                  Billing address
                </div>
                <div
                  class="flex h-[40px] items-center justify-between border border-gray-200 bg-white px-[12px]"
                  :style="inputStyle"
                >
                  <div class="flex items-center gap-[8px]">
                    <span class="text-[14px]">🇹🇲</span>
                    <span class="text-[14px]" :style="{ color: textColor }">
                      Turkmenistan
                    </span>
                  </div>
                  <span class="text-[12px] text-gray-300">▾</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Pay button -->
      <button class="w-full text-[14px] font-medium" :style="btnStyle" disabled>
        Pay now
      </button>
    </div>
  </div>
</template>
