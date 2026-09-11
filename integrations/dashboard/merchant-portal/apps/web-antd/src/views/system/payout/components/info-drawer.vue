<script setup lang="tsx">
import type { OperationLog } from '#/api/monitor/operlog/model';

import { useVbenDrawer } from '@vben/common-ui';

import { Description, useDescription } from '#/components/description';
import { $t } from '#/locales';
import { renderHttpMethodTag, renderJsonPreview } from '#/utils/render';

const [BasicDrawer, drawerApi] = useVbenDrawer({
  onOpenChange: handleOpenChange,
});

const [registerDescription, { setDescProps }] = useDescription({
  column: 1,
  schema: [
    {
      field: 'resourceId',
      label: 'Resource ID',
      show: (data) => {
        return data && data.resourceId;
      },
    },
    // {
    //   field: 'serviceModule',
    //   label: $t('settings.audit.systemModule'),
    //   labelMinWidth: 80,
    //   render(value, { businessType }) {
    //     const operType = renderDict(
    //       businessType ?? '0',
    //       DictEnum.SYS_OPER_TYPE,
    //     );
    //     return (
    //       <div class="flex items-center">
    //         <Tag>{value ?? 'unknown'}</Tag>
    //         {operType}
    //       </div>
    //     );
    //   },
    // },
    {
      field: 'operatorName',
      label: $t('settings.audit.operator'),
    },
    {
      field: 'operationDesc',
      label: $t('settings.audit.operationDesc'),
    },
    {
      field: 'operUrl',
      label: $t('settings.audit.operationUrl'),
      render(_, data) {
        const { requestUrl, httpMethod } = data;
        const methodTag = renderHttpMethodTag(httpMethod ?? 'GET');
        return (
          <span>
            {methodTag} {requestUrl}
          </span>
        );
      },
    },
    {
      field: 'errorStack',
      label: $t('settings.audit.errorStack'),
      render(value) {
        return (
          <div class="max-h-[300px] overflow-y-auto font-bold text-red-600">
            {value}
          </div>
        );
      },
      show: (data) => {
        return data && data.errorStack;
      },
    },
    /**
     * 默认word-break: break-word;会导致json预览样式异常
     */
    {
      field: 'requestParams',
      label: $t('settings.audit.request'),
      render(value) {
        return (
          <div class="max-h-[300px] w-full overflow-y-auto">
            {renderJsonPreview(value ?? '')}
          </div>
        );
      },
      show: (data) => {
        return data && data.requestParams;
      },
    },
    {
      field: 'responseBody',
      label: $t('settings.audit.response'),
      render(value = '') {
        return (
          <div class="max-h-[300px] w-full overflow-y-auto">
            {renderJsonPreview(value)}
          </div>
        );
      },
      show(data) {
        return data && data.responseBody;
      },
    },
    {
      field: 'duration',
      label: $t('settings.audit.operationTime'),
      render(value) {
        return `${value} ms`;
      },
    },
    {
      field: 'operateTime',
      label: $t('settings.audit.createDate'),
    },
  ],
});

function handleOpenChange(open: boolean) {
  if (!open) {
    return null;
  }
  const { record } = drawerApi.getData() as { record: OperationLog };
  setDescProps({ data: record }, true);
}
</script>

<template>
  <BasicDrawer
    :footer="false"
    class="w-[600px]"
    :title="$t('settings.audit.operationLogInfo')"
  >
    <Description @register="registerDescription" />
  </BasicDrawer>
</template>

<style scoped lang="scss">
:deep(.jv-code) {
  background-color: #fbfbfb;
  border-radius: 8px;

  .jv-string,
  .jv-number {
    color: #3ab54a;
  }
}
</style>
