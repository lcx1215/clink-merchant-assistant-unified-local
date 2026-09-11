import type { MaybePromise } from '@vben/types';

import type { VbenFormProps } from '#/adapter/form';

import { ref } from 'vue';

import { formatDate } from '@vben/utils';

import { cloneDeep, isFunction, pickBy } from 'lodash-es';

export interface UseSearchFormOptions<T extends Record<string, any>> {
  initialValues: T;
  onSubmit?: (values: any) => MaybePromise<void>;
  afterSubmit?: () => MaybePromise<void>;
  fieldMappingTime?: VbenFormProps['fieldMappingTime'];
}

export function useSearchForm<T extends Record<string, any>>(
  options: UseSearchFormOptions<T>,
) {
  const { initialValues, afterSubmit, onSubmit, fieldMappingTime } = options;
  // 用于双向绑定使用
  const formValues = ref<T>(cloneDeep(initialValues));
  // 用于提交表单使用 需要做数据转换
  const submitFormValues = ref<Record<string, any>>({});

  async function handleFormSubmit() {
    submitFormValues.value = cloneDeep(formValues.value);
    // 过滤空参数 空参数会导致查询结果异常
    // 不能使用!! 会导致状态0也被排除
    let filterParams = pickBy(
      submitFormValues.value,
      (value) => !['', null, undefined].includes(value),
    );
    // 处理区间参数
    if (fieldMappingTime) {
      filterParams = handleRangeTimeValue(
        filterParams,
        options.fieldMappingTime,
      );
    }
    // 赋值
    submitFormValues.value = filterParams as any;
    // Reflect.deleteProperty(filterParams, 'date');
    if (isFunction(onSubmit)) {
      await onSubmit(filterParams);
    }
  }

  async function handleFormReset() {
    formValues.value = cloneDeep(cloneDeep(initialValues));
    submitFormValues.value = {};
    if (isFunction(afterSubmit)) {
      await afterSubmit();
    }
  }

  return {
    formValues,
    submitFormValues,
    handleFormSubmit,
    handleFormReset,
  };
}

/**
 * 源码同packages\@core\ui-kit\form-ui\src\components\form-actions.vue
 * @param values 表单值
 * @param fieldMappingTime 区间选择器 字段映射
 * @returns 格式化后的值
 */
function handleRangeTimeValue(
  values: Record<string, any>,
  fieldMappingTime: VbenFormProps['fieldMappingTime'],
) {
  // 需要深拷贝 可能是readonly的
  values = cloneDeep(values);
  if (!fieldMappingTime || !Array.isArray(fieldMappingTime)) {
    return values;
  }

  fieldMappingTime.forEach(
    ([field, [startTimeKey, endTimeKey], format = 'YYYY-MM-DD']) => {
      if (startTimeKey && endTimeKey && values[field] === null) {
        Reflect.deleteProperty(values, startTimeKey);
        Reflect.deleteProperty(values, endTimeKey);
        // delete values[startTimeKey];
        // delete values[endTimeKey];
      }

      if (!values[field]) {
        Reflect.deleteProperty(values, field);
        // delete values[field];
        return;
      }

      const [startTime, endTime] = values[field];
      if (format === null) {
        values[startTimeKey] = startTime;
        values[endTimeKey] = endTime;
      } else if (isFunction(format)) {
        values[startTimeKey] = format(startTime, startTimeKey);
        values[endTimeKey] = format(endTime, endTimeKey);
      } else {
        const [startTimeFormat, endTimeFormat] = Array.isArray(format)
          ? format
          : [format, format];

        values[startTimeKey] = startTime
          ? formatDate(startTime, startTimeFormat)
          : undefined;
        values[endTimeKey] = endTime
          ? formatDate(endTime, endTimeFormat)
          : undefined;
      }
      // delete values[field];
      Reflect.deleteProperty(values, field);
    },
  );
  return values;
}
