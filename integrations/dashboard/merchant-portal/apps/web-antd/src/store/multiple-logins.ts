import { shallowRef } from 'vue';

import { $t } from '@vben/locales';
import { useAccessStore } from '@vben/stores';

import { Modal } from 'ant-design-vue';
import { defineStore } from 'pinia';

/**
 * 解决多标签页 重复登录账号的问题
 */
export const useMultipleLoginsStore = defineStore('app-multiple-logins', () => {
  /**
   * 标签页通信
   */
  const broadcastChannel = shallowRef(new BroadcastChannel('multiple-logins'));

  /**
   * 监听tab切换消息 租户/商户已经切换 弹窗提示强制刷新
   */
  function startListeningMessage() {
    broadcastChannel.value.addEventListener('message', showReloadPageModal);
  }

  const accessStore = useAccessStore();

  // 设置一个标志位来记录是否已经弹窗过
  let modal: null | ReturnType<(typeof Modal)['confirm']> = null;
  function showReloadPageModal() {
    console.log('接收消息');
    /**
     * 通过token来判断当前是否在登录页面
     * 如果是在登录页面则不进行操作 其他页面则弹窗
     */
    const emptyToken = !accessStore.accessToken;
    if (!emptyToken) {
      /**
       * 已经弹窗过 则不再进行弹窗 只弹窗一次
       */
      if (modal) {
        return;
      }

      modal = Modal.confirm({
        title: $t('pages.common.tip'),
        content: $t('component.loginyet'),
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
   * 发送消息 通知租户/商户已经切换
   */
  function sendMultipleLoginsMessage() {
    console.log('发送消息');
    broadcastChannel.value.postMessage('');
  }

  function $reset() {
    // 不需要移除事件监听 跟随浏览器的生命周期
    // broadcastChannel.value.removeEventListener('message', showReloadPageModal);
    modal = null;
  }

  return {
    $reset,
    sendMultipleLoginsMessage,
    startListeningMessage,
  };
});
