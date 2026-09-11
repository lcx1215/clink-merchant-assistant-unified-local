<script setup lang="tsx">
import type { FormInstance } from 'ant-design-vue';
import type { MenuInfo } from 'ant-design-vue/es/menu/src/interface';

import type { SubscriptionInfo } from '#/api/subscription/model';

import { computed, ref } from 'vue';

import { useAccess } from '@vben/access';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { DownOutlined } from '@ant-design/icons-vue';
import {
  Dropdown,
  Form,
  FormItem,
  Input,
  Menu,
  MenuItem,
  Modal,
} from 'ant-design-vue';

import { subscriptionCancelSubscription } from '#/api/subscription';
import { getDictOptions } from '#/utils/dict';

const props = defineProps<{
  subscriptionId: string;
  subscriptionInfo: SubscriptionInfo;
}>();

const emit = defineEmits<{ afterCancel: [string] }>();

async function handleCancel(subscriptionId: string) {
  const data = ref({
    cancelReason: '',
  });
  const formInstance = ref<FormInstance>();
  Modal.confirm({
    title: $t('subscriptions.confirmCancelSubscriptionTip'),
    content: () => (
      <div class="flex flex-col">
        <span class="mb-2 font-semibold">
          {$t('subscriptions.confirmCancelSubscription')}
        </span>
        <Form model={data.value} ref={formInstance}>
          <FormItem
            name={'cancelReason'}
            rules={[
              {
                required: true,
                message: $t(
                  'subscriptions.confirmCancelSubscriptionPlaceholder',
                ),
              },
            ]}
          >
            <Input
              placeholder={$t(
                'subscriptions.confirmCancelSubscriptionPlaceholder',
              )}
              v-model:value={data.value.cancelReason}
            />
          </FormItem>
        </Form>
      </div>
    ),
    centered: true,
    okButtonProps: { danger: true },
    async onOk() {
      if (!formInstance.value) {
        return;
      }
      // 校验必填
      await formInstance.value.validate();
      // 取消订阅
      await subscriptionCancelSubscription({
        subscriptionId,
        reason: data.value.cancelReason,
      });
      // await refreshTab();
      emit('afterCancel', subscriptionId);
    },
  });
}

async function handleMenuItemClick(menuInfo: MenuInfo) {
  switch (menuInfo.key) {
    case 'cancelSubscription': {
      handleCancel(props.subscriptionId);
      break;
    }
  }
}

const { hasAccessByCodes } = useAccess();
// 从字典获取可取消的状态
const couldCancelOptions = getDictOptions(
  DictEnum.cancel_subscription_status,
  true,
);
const couldCancelSubscription = computed(() => {
  /**
   * 包含可取消的状态
   * !props.subscriptionInfo.cancelAtPeriodEnd 没有取消过为空
   * 有取消的权限
   */
  return (
    !!couldCancelOptions.some(
      (item) => item.value === props.subscriptionInfo.status,
    ) &&
    !props.subscriptionInfo.cancelAtPeriodEnd &&
    hasAccessByCodes(['subscription:subscription:cancel'])
  );
});
</script>

<template>
  <Dropdown placement="bottomRight">
    <template #overlay>
      <Menu @click="handleMenuItemClick">
        <!-- <MenuItem key="updateSubscription"> Update subscription </MenuItem>
        <MenuItem key="pausePayment"> Pause payment colletion </MenuItem>
        <MenuItem key="sharePayment"> Share payment update link </MenuItem>
        <MenuItem key="exclude"> Exclude from auto-cancellation </MenuItem>
        <MenuItem key="oneTimeInvoice"> Create one-time invoice </MenuItem> -->
        <MenuItem key="cancelSubscription">
          <span class="text-red-500"> Cancel subscription </span>
        </MenuItem>
      </Menu>
    </template>
    <!-- 订阅取消 现在只有一个状态if直接加在这里  后续加功能需要移动到上面item判断 -->
    <a-button v-if="couldCancelSubscription">
      {{ $t('pages.common.action') }} <DownOutlined />
    </a-button>
  </Dropdown>
</template>
