import type { TimelineParams } from '#/api/log/model';

import { ref } from 'vue';

export function useLoadmore<DataType>(props: {
  api: (params: TimelineParams) => Promise<DataType[]>;
  endProp: keyof DataType;
  pageSize: number;
  resourceId: string;
}) {
  const { pageSize, api, endProp, resourceId } = props;

  // 是否已经加载完毕
  const isEnd = ref(false);
  // 表格loading
  const loading = ref(false);

  const dataSource = ref<DataType[]>([]);

  async function init() {
    try {
      loading.value = true;

      const resp = await api({
        resourceId,
        size: pageSize,
      });

      // 可能会有空数据的情况
      if (resp && resp.length === 0) {
        isEnd.value = true;
        return;
      }
      // 当前页的返回total小于设置的size 则已经到底部
      if (resp && resp.length < pageSize) {
        isEnd.value = true;
      }
      dataSource.value = resp;
      return resp;
    } catch (error) {
      console.error(error);
    } finally {
      loading.value = false;
    }
  }
  // onMounted(init);

  async function loadMore() {
    try {
      loading.value = true;

      const lastTime = ((
        dataSource.value[dataSource.value.length - 1] as DataType
      )?.[endProp] ?? '') as string;

      const records = await api({
        resourceId,
        size: pageSize,
        lastTime,
      });

      // 判断是否已经加载完毕
      if (records && records.length === 0) {
        isEnd.value = true;
        return;
      }
      // 当前页的返回total小于设置的size 则已经到底部
      if (records && records.length < pageSize) {
        isEnd.value = true;
      }
      // 有数据则直接push
      dataSource.value.push(...(records as any));
    } catch (error) {
      console.error(error);
    } finally {
      loading.value = false;
    }
  }

  function reset() {
    isEnd.value = false;
    loading.value = false;
    dataSource.value = [];
  }

  return {
    isEnd,
    dataSource,
    loading,
    loadMore,
    reset,
    init,
  };
}
