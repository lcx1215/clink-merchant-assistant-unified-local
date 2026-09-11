<script setup lang="ts">
import type { PopoverProps } from 'ant-design-vue';

import { computed } from 'vue';

import { $t } from '@vben/locales';

import {
  DesktopOutlined,
  GlobalOutlined,
  HomeOutlined,
} from '@ant-design/icons-vue';
import { Popover } from 'ant-design-vue';
import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import dayjsTimezonePlugin from 'dayjs/plugin/timezone';
import dayjsUTCPlugin from 'dayjs/plugin/utc';

import { useMerchantStore } from '#/store/merchant';

const props = withDefaults(defineProps<Props>(), {
  value: '',
  valueFormat: '',
  pattern: 'YYYY-MM-DD HH:mm:ss',
  popoverProps: () => ({}),
});

dayjs.extend(dayjsUTCPlugin);
dayjs.extend(dayjsTimezonePlugin);
dayjs.extend(customParseFormat);

const DEFAULT_PATTERN = 'YYYY-MM-DD HH:mm:ss';

interface Props {
  value?: string;
  /** 可能需要自定义value展示 */
  valueFormat?: string;
  /** 需要解析的格式 即字段value的格式 */
  pattern?: string;
  popoverProps?: PopoverProps;
}

const valueFormatComputed = computed(() => {
  if (props.valueFormat) {
    return props.valueFormat;
  }
  return props.value;
});

/**
 * 将 value 按 pattern 解析为 UTC 时间, 再转换到指定时区并格式化
 * @param tz 目标时区, 不传则保持 UTC
 * @returns 格式化后的时间字符串, 解析失败/时区非法返回 null
 */
function formatInTimezone(tz?: null | string) {
  const { value, pattern } = props;
  // 先做为utc时间 而非带本地机器时区的dayjs对象
  let dateTime = dayjs.utc(value, pattern);
  if (!dateTime.isValid()) {
    return null;
  }
  try {
    if (tz) {
      // 加上时区
      dateTime = dayjs.tz(dateTime, tz);
    }
    return dateTime.format(DEFAULT_PATTERN);
  } catch (error) {
    console.error(error);
    return null;
  }
}

const utcDateTime = computed(() => formatInTimezone());

/** value 能否被正常解析, 解析不了直接退化为展示原始字符串 */
const isValidValue = computed(() => utcDateTime.value !== null);

const deviceTimezone = computed(() => {
  try {
    // 获取时区 如asia/shanghai  兜底UTC(应该不会走到这里)
    const tz = dayjs.tz.guess();
    return tz;
  } catch (error) {
    console.error(error);
    return null;
  }
});

const deviceTime = computed(() => {
  if (!deviceTimezone.value) {
    return null;
  }
  return formatInTimezone(deviceTimezone.value);
});

const merchantStore = useMerchantStore();
const merchantTimezone = computed(() => {
  // 获取不到当前商户 不处理
  if (!merchantStore.currentMerchant) {
    return null;
  }
  return merchantStore.currentMerchant.timezone;
});
const merchantTime = computed(() => {
  // 获取不到当前商户 不处理
  if (!merchantTimezone.value) {
    return null;
  }
  return formatInTimezone(merchantTimezone.value);
});
</script>

<template>
  <Popover v-if="isValidValue" v-bind="popoverProps">
    <template #title> {{ $t('component.localTimeTooltip.title') }} </template>
    <template #content>
      <div class="local-time-container">
        <!-- 商户后台设置时区 -->
        <div v-if="merchantTimezone && merchantTime" class="local-time-item">
          <span class="local-time-item__label">
            <HomeOutlined />
            {{ $t('component.localTimeTooltip.merchant') }} ({{
              merchantTimezone
            }})
          </span>
          <span class="local-time-item__content"> {{ merchantTime }}</span>
        </div>

        <!-- 设备时区 -->
        <div v-if="deviceTimezone && deviceTime" class="local-time-item">
          <span class="local-time-item__label">
            <DesktopOutlined />
            {{ $t('component.localTimeTooltip.device') }} ({{ deviceTimezone }})
          </span>
          <span class="local-time-item__content"> {{ deviceTime }}</span>
        </div>

        <!-- UTC时区 取自身 -->
        <div class="local-time-item">
          <span class="local-time-item__label">
            <GlobalOutlined />
            UTC
          </span>
          <span class="local-time-item__content"> {{ utcDateTime }}</span>
        </div>
      </div>
    </template>

    <span class="hover:cursor-pointer">{{ valueFormatComputed }}</span>
  </Popover>

  <!-- 校验不通过, 退化为展示原始字符串 -->
  <span v-else>{{ valueFormatComputed }}</span>
</template>

<style lang="scss" scoped>
.local-time-container {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 360px;
}

.local-time-item {
  display: flex;
  align-items: center;
  justify-content: space-between;

  &__label {
    display: flex;
    flex: 1;
    gap: 8px;
    align-items: center;
    color: #1a1a1a99;
  }

  &__content {
    display: flex;
    flex: 1;
    flex-shrink: 0;
    justify-content: flex-end;
    font-family: monospace;
    font-weight: 500;
  }
}
</style>
