import { $t } from '@vben/locales';
import { downloadFileFromBlob } from '@vben/utils';

import { Modal } from 'ant-design-vue';
import dayjs from 'dayjs';
import { isFunction } from 'lodash-es';

export function downloadAndAlertKey(data: {
  fileName?: string;
  keyContent: string;
  onCopy?: () => void;
}) {
  const {
    keyContent,
    fileName = `clink-api-keys-${dayjs().valueOf()}.txt`,
    onCopy,
  } = data;

  // 创建txt文件
  const content = keyContent;
  const blob = new Blob([content], { type: 'text/plain' });
  downloadFileFromBlob({
    fileName,
    source: blob,
  });
  // 弹窗提示
  Modal.info({
    title: $t('developer.keyTip'),
    content: keyContent,
    okText: $t('pages.common.copy'),
    onOk() {
      if (isFunction(onCopy)) {
        onCopy();
      }
    },
  });
}
