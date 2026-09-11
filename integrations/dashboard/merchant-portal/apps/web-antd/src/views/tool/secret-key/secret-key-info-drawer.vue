<script setup lang="ts">
import type { KmsInfo } from '#/api/kms/model';

import { computed, onMounted, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Descriptions, DescriptionsItem } from 'ant-design-vue';

import { kmsGetAllUserIds, kmsInfo } from '#/api/kms';
import { OptionsTag } from '#/components/table';
import { useCopy } from '#/utils/hooks';
import { renderDict, renderJsonPreview } from '#/utils/render';

import { autoGenerateOptions, keyStatusOptions } from './data';

const current = ref<KmsInfo | null>(null);
const [BasicDrawer, drawerApi] = useVbenDrawer({
  title: 'Details',
  footer: false,
  class: 'w-[700px]',
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    const { id } = drawerApi.getData() as { id: string };
    const resp = await kmsInfo(id);
    current.value = resp;

    drawerApi.drawerLoading(false);
  },
  onClosed() {
    current.value = null;
  },
});

const { copyText } = useCopy();

const userOptions = ref<{ label: string; value: string }[]>([]);
onMounted(async () => {
  const userList = await kmsGetAllUserIds();
  userOptions.value = userList.map((item) => ({
    label: item.email,
    value: item.userId,
  }));
});

function toEmails(field: 'adminPermissions' | 'userPermissions') {
  return (
    current.value?.[field]?.split?.(',').map?.((item) => {
      const user = userOptions.value.find((u) => u.value === item);
      return user?.label ?? '-';
    }) ?? []
  );
}

const currentUserEmails = computed(() => {
  const emails = toEmails('userPermissions');
  return emails?.join(',');
});

const currentAdminEmails = computed(() => {
  const emails = toEmails('adminPermissions');
  return emails?.join(',');
});
</script>

<template>
  <BasicDrawer>
    <Descriptions v-if="current" :column="1" bordered size="middle">
      <DescriptionsItem label="ID">
        {{ current.id }}
      </DescriptionsItem>
      <DescriptionsItem label="Name">
        {{ current.name }}
      </DescriptionsItem>
      <DescriptionsItem label="Version">
        {{ current.version }}
      </DescriptionsItem>
      <DescriptionsItem label="Type">
        <component :is="renderDict(current.type, 'kms_keys_type')" />
      </DescriptionsItem>
      <DescriptionsItem v-if="current.publicKey" label="PublicKey">
        <div class="max-h-[300px] overflow-auto rounded-lg bg-gray-200 p-2">
          {{ current.publicKey }}
        </div>
        <a-button
          class="mt-2"
          size="small"
          @click="copyText(current.publicKey)"
        >
          复制
        </a-button>
      </DescriptionsItem>
      <DescriptionsItem label="Description">
        {{ current.description ?? '-' }}
      </DescriptionsItem>
      <DescriptionsItem label="Extension">
        <component :is="renderJsonPreview(current.extension)" />
      </DescriptionsItem>
      <DescriptionsItem label="Admin Permissions">
        {{ currentAdminEmails }}
      </DescriptionsItem>
      <DescriptionsItem label="User Permissions">
        {{ currentUserEmails }}
      </DescriptionsItem>
      <DescriptionsItem label="Service Permissions">
        {{ current.servicePermissions }}
      </DescriptionsItem>
      <DescriptionsItem label="Valid From">
        {{ current.validFrom }}
      </DescriptionsItem>
      <DescriptionsItem label="Valid To">
        {{ current.validTo ?? '-' }}
      </DescriptionsItem>
      <DescriptionsItem label="Status">
        <OptionsTag :value="current.status" :options="keyStatusOptions" />
      </DescriptionsItem>
      <DescriptionsItem label="keyPair GenerateType">
        <OptionsTag
          :value="current.keyPairGenerateFlag"
          :options="autoGenerateOptions"
        />
      </DescriptionsItem>
      <DescriptionsItem label="CreateTime">
        {{ current.createTime }}
      </DescriptionsItem>
      <DescriptionsItem label="createBy">
        {{ current.createBy }}
      </DescriptionsItem>
      <DescriptionsItem label="createTime">
        {{ current.createTime }}
      </DescriptionsItem>
      <DescriptionsItem label="updateBy">
        {{ current.updateBy }}
      </DescriptionsItem>
      <DescriptionsItem label="updateTime">
        {{ current.updateTime }}
      </DescriptionsItem>
    </Descriptions>
  </BasicDrawer>
</template>
