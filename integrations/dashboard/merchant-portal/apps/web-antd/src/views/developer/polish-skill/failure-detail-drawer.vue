<script setup lang="ts">
import type { FailureDetailDrawerState, PolishSkillTaskFailure } from './type';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { Button } from 'ant-design-vue';

import { merchantSkillFailure } from './api';
import FailureDetail from './failure-detail.vue';

const emit = defineEmits<{
  reupload: [skillId: string];
}>();

const detail = ref<PolishSkillTaskFailure>();
const skillId = ref('');
const skillName = ref('');

const title = computed(() => $t('developer.polishSkill.failureDrawerTitle'));

const [Drawer, drawerApi] = useVbenDrawer({
  class: 'w-[480px]',
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return;
    }
    const data = drawerApi.getData() as FailureDetailDrawerState | undefined;
    if (!data?.skillId) {
      return;
    }
    skillId.value = data.skillId;
    skillName.value = data.skillName;
    detail.value = undefined;
    try {
      drawerApi.drawerLoading(true);
      detail.value = await merchantSkillFailure(data.skillId);
    } catch (error) {
      console.error(error);
    } finally {
      drawerApi.drawerLoading(false);
    }
  },
  onClosed() {
    detail.value = undefined;
    skillId.value = '';
    skillName.value = '';
  },
});

function handleReupload() {
  if (!skillId.value) {
    return;
  }
  const currentSkillId = skillId.value;
  drawerApi.close();
  emit('reupload', currentSkillId);
}
</script>

<template>
  <Drawer :title="title">
    <template #footer>
      <Button
        v-access:code="['portal:skillmarketplace:edit']"
        type="primary"
        @click="handleReupload"
      >
        {{ $t('developer.polishSkill.reupload') }}
      </Button>
    </template>

    <div :class="cn('flex flex-col gap-4 py-1')">
      <p class="text-muted-foreground mb-0 text-sm leading-relaxed">
        {{ $t('developer.polishSkill.failureDrawerDescription') }}
      </p>
      <FailureDetail v-if="detail" :detail="detail" :skill-name="skillName" />
    </div>
  </Drawer>
</template>
