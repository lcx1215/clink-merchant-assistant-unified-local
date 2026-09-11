import { ref } from 'vue';

import { $t } from '@vben/locales';

import { Form, Input, Modal } from 'ant-design-vue';

import { merchantCancelPayout } from '#/api/payout';

export function cancelPayout(payoutId: string, cb: () => void) {
  const content = ref('');

  Modal.confirm({
    title: $t('balance.cancel.title'),
    content: () => (
      <Form layout="vertical">
        <Form.Item label={$t('balance.cancel.cancelReason')}>
          <Input
            placeholder={$t('ui.formRules.required')}
            v-model:value={content.value}
          />
        </Form.Item>
      </Form>
    ),
    onOk: async () => {
      await merchantCancelPayout({
        failMessage: content.value,
        payoutId,
      });
      cb();
    },
  });
}
