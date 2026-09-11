import { $t } from '@vben/locales';

import { message, Modal } from 'ant-design-vue';

import { priceDelete } from '#/api/product';

export const RECURRING_PRICING_MODELS = {
  /**
   * 固定费率
   */
  FLAT_RATE: 'FLAT_RATE',
  /**
   * 套餐定价
   */
  PER_SEAT: 'PER_SEAT',
};

/**
 * 价格删除确认 分为本地删除(新增产品时)/api删除
 * @param item 价格数据
 * @param options 回调函数
 * @param options.localCallback 本地删除回调
 * @param options.remoteCallback 接口删除回调
 */
export function priceDeleteConfirm(
  item: any,
  options?: {
    localCallback?: () => void;
    remoteCallback?: () => void;
  },
) {
  // 是否接口删除
  const isRemoteDelete = !!item.productId;

  const refs = item.refs || 0;
  if (isRemoteDelete && item.refs) {
    message.error(
      $t('product.priceDelete.refs', {
        count: refs,
      }),
    );
    return;
  }

  const content = isRemoteDelete
    ? $t('product.priceDelete.remoteConfirm')
    : $t('product.priceDelete.localConfirm');
  Modal.confirm({
    title: $t('product.priceDelete.tip'),
    content,
    onOk: async () => {
      const { localCallback, remoteCallback } = options ?? {};
      // 给本地删除使用
      if (!isRemoteDelete && localCallback) {
        localCallback();
        return;
      }
      await priceDelete(item.priceId);
      if (remoteCallback) {
        remoteCallback();
      }
    },
  });
}
