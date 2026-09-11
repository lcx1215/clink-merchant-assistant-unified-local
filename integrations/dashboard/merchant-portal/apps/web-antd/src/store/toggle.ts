import { shallowRef } from 'vue';

import { $t } from '@vben/locales';

import { Modal } from 'ant-design-vue';
import { defineStore } from 'pinia';

import { currentTenantAndMerchant } from '#/api/portal/merchant-auth';

import { useMerchantStore } from './merchant';
import { useTenantStore } from './tenant';

/**
 * 租户和商户切换 store
 */
export const useTenantAndMerchantToggleStore = defineStore('app-toggle', () => {
  const tenantStore = useTenantStore();
  const merchantStore = useMerchantStore();

  /**
   * 标签页通信
   */
  const broadcastChannel = shallowRef(new BroadcastChannel('tabChange'));

  async function initSelected() {
    const resp = await currentTenantAndMerchant();
    const { tenant, dynamicMerchant, merchantList } = resp;

    // 租户选中
    if (tenant.tenantId) {
      tenantStore.currentTenantId = tenant.tenantId;
      tenantStore.lastSelectedTenantId = tenant.tenantId;
      tenantStore.currentTenant = tenant;
    }
    // 商户选中
    if (dynamicMerchant.merchantId) {
      merchantStore.setMerchantList(merchantList);
      merchantStore.currentMechantId = dynamicMerchant.merchantId;
      merchantStore.lastSelectedMerchantId = dynamicMerchant.merchantId;
    }
  }

  // 设置一个标志位来记录是否已经弹窗过
  let modal: null | ReturnType<(typeof Modal)['confirm']> = null;
  function showReloadPageModal() {
    /**
     * document.hidden 判断是否tab已经隐藏
     * document.hasFocus 是否获取焦点 适用于同一浏览器开多窗口的情况
     */
    if (document.hidden || !document.hasFocus()) {
      /**
       * 已经弹窗过 则不再进行弹窗 只弹窗一次
       */
      if (modal) {
        return;
      }
      modal = Modal.confirm({
        title: $t('pages.common.tip'),
        content: $t('component.tenantOrMerchantChange.tip'),
        centered: true,
        // 点击遮罩关闭
        maskClosable: false,
        // esc关闭
        keyboard: false,
        cancelButtonProps: {
          // 不显示 `取消` 按钮
          prefixCls: 'hidden',
        },
        okText: $t('component.tenantOrMerchantChange.reload'),
        onOk: () => {
          location.reload();
        },
      });
    }
  }

  /**
   * 监听tab切换消息 租户/商户已经切换 弹窗提示强制刷新
   */
  broadcastChannel.value.addEventListener('message', showReloadPageModal);

  /**
   * 发送消息 通知租户/商户已经切换
   */
  function sendTenantOrMerchantChangeMessage() {
    broadcastChannel.value.postMessage('tabChange');
  }

  /**
   * 必须implements这个function
   */
  function $reset() {
    // 移除事件监听BroadcastChannel
    broadcastChannel.value.removeEventListener('message', showReloadPageModal);
    console.log('broadcastChannel - tabChange event removed.');
    modal = null;
  }

  return {
    initSelected,
    $reset,
    showReloadPageModal,
    sendTenantOrMerchantChangeMessage,
  };
});
