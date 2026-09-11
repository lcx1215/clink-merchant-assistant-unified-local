<script lang="tsx">
import { defineComponent, onMounted, onUnmounted, ref } from 'vue';

import { DictEnum } from '@vben/constants';
import { cn } from '@vben/utils';

import { Empty, SkeletonButton } from 'ant-design-vue';

import { merchantPayoutList } from '#/api/payout';
import { DictTag } from '#/components/dict';
import { formatCurrencyAmount } from '#/utils/currency';
import { getDictOptions } from '#/utils/dict';
import { emitter } from '#/views/balances/common';
import BankView from '#/views/balances/components/bank-view.vue';

export default defineComponent({
  setup() {
    const payoutList = ref<any[]>([]);
    const loading = ref(false);

    async function loadData() {
      loading.value = true;

      const resp = await merchantPayoutList({ pageNum: 1, pageSize: 3 });
      payoutList.value = resp.rows;

      loading.value = false;
    }

    onMounted(loadData);

    onMounted(() => {
      emitter.on('payout', loadData);
      emitter.on('cancelPayout', loadData);
    });

    onUnmounted(() => {
      emitter.off('payout');
      emitter.off('cancelPayout');
    });

    const statusOptions = getDictOptions(DictEnum.payout_order_status);

    const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;

    return {
      payoutList,
      loading,
      statusOptions,
      simpleImage,
    };
  },
  render() {
    const { loading, payoutList, statusOptions, simpleImage } = this;

    if (loading) {
      return (
        <div>
          {[1, 2, 3].map((i) => (
            <div
              class={cn(
                { 'border-b border-slate-100': i < 3 },
                'flex h-12 items-center justify-between px-6',
              )}
              key={i}
            >
              <SkeletonButton
                active
                size="small"
                style={{ width: '120px', height: '16px' }}
              />
              <SkeletonButton
                active
                size="small"
                style={{ width: '88px', height: '16px' }}
              />
            </div>
          ))}
        </div>
      );
    }

    if (payoutList.length === 0) {
      return <Empty image={simpleImage} />;
    }

    return (
      <div>
        {payoutList.map((item, index) => (
          <div
            class={cn(
              {
                'border-b border-slate-100': index < payoutList.length - 1,
              },
              'flex h-12 items-center justify-between px-2 text-sm text-[#353A44] transition-colors duration-200 hover:bg-slate-50/70',
            )}
            key={item.payoutId}
          >
            <span class="font-medium">
              <BankView bank={item} />
            </span>
            <div class="flex items-center gap-2 tabular-nums">
              <DictTag dicts={statusOptions} value={item.payoutStatus} />
              {item.currency}{' '}
              {formatCurrencyAmount(item.payoutAmount, item.currency)}
            </div>
          </div>
        ))}
      </div>
    );
  },
});
</script>
