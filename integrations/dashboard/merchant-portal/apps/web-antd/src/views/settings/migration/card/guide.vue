<script setup lang="ts">
import { onMounted, ref } from 'vue';

import { cn } from '@vben/utils';

import {
  CheckCircleFilled,
  CreditCardOutlined,
  DatabaseOutlined,
  LockOutlined,
  ReadOutlined,
  RocketOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons-vue';
import { Button, Card, Modal, Skeleton } from 'ant-design-vue';

import { $t } from '#/locales';

import { useMigrationRoute } from '../steps/hook';
import { getCardMigrationProgress, startCardMigration } from './api';

interface Props {
  taskId?: null | string;
}

const props = defineProps<Props>();

const { toCardProgressPage, toCardResultPage } = useMigrationRoute();

const pageLoading = ref(true);
const migrationData = ref({
  totalCards: 0,
  estimatedRemainingMinutes: 0,
});

function startMigration() {
  if (props.taskId) {
    Modal.confirm({
      title: $t('settings.migration.card.guide.confirm.title'),
      content: $t('settings.migration.card.guide.confirm.content'),
      onOk: async () => {
        try {
          await startCardMigration(props.taskId!);
          toCardProgressPage(props.taskId!);
        } catch (error) {
          console.error('Failed to start migration:', error);
        }
      },
    });
  }
}

onMounted(async () => {
  if (!props.taskId) return;
  try {
    pageLoading.value = true;
    const resp = await getCardMigrationProgress(props.taskId);
    if (resp) {
      // 已经在迁移中，跳转到进度页
      if (['IN_PROGRESS', 'PAUSED'].includes(resp.status)) {
        await toCardProgressPage(props.taskId!);
        return;
      }
      if (resp.status === 'COMPLETE') {
        await toCardResultPage(props.taskId!);
        return;
      }

      migrationData.value = {
        totalCards: resp.totalCards || 0,
        estimatedRemainingMinutes: resp.estimatedRemainingMinutes || 0,
      };
    }
  } catch (error) {
    console.error('Failed to fetch progress:', error);
  } finally {
    pageLoading.value = false;
  }
});
</script>

<template>
  <div v-if="!pageLoading" :class="cn('container mx-auto py-5')">
    <!-- Header -->
    <div :class="cn('mb-6 flex items-center justify-between')">
      <div :class="cn('flex items-center gap-4')">
        <!-- <Button type="text" @click="toMigrationIndex">
          <ArrowLeftOutlined />
        </Button> -->
        <div :class="cn('flex items-center gap-3')">
          <div
            :class="
              cn(
                'flex h-10 w-10 items-center justify-center rounded bg-blue-600 text-white',
              )
            "
          >
            <CreditCardOutlined :style="{ fontSize: '20px' }" />
          </div>
          <div>
            <h1 :class="cn('text-lg font-bold leading-tight')">
              {{ $t('settings.migration.card.guide.title') }}
            </h1>
            <p :class="cn('text-sm text-gray-500')">
              {{ $t('settings.migration.card.guide.desc') }}
            </p>
          </div>
        </div>
      </div>
      <div>
        <Button
          type="primary"
          @click="startMigration"
          :disabled="pageLoading"
          :loading="pageLoading"
        >
          <RocketOutlined />
          {{ $t('settings.migration.card.guide.startBtn') }}
        </Button>
      </div>
    </div>

    <!-- Content -->
    <div :class="cn('flex flex-col gap-6')">
      <!-- Card 1: Before You Start -->
      <Card :class="cn('w-full')">
        <h2 :class="cn('mb-2 text-lg font-bold')">
          {{ $t('settings.migration.card.guide.beforeTitle') }}
        </h2>
        <p :class="cn('mb-6 text-gray-500')">
          {{ $t('settings.migration.card.guide.beforeDesc') }}
        </p>

        <!-- Step Item -->
        <div :class="cn('mb-4 flex items-start rounded-lg bg-gray-50 p-4')">
          <CheckCircleFilled :class="cn('mr-3 mt-1 text-xl text-blue-600')" />
          <div>
            <h3 :class="cn('font-medium')">
              {{ $t('settings.migration.card.guide.steps.forwardingApiTitle') }}
            </h3>
            <p :class="cn('text-sm text-gray-500')">
              {{ $t('settings.migration.card.guide.steps.forwardingApiDesc') }}
            </p>
          </div>
        </div>

        <!-- Help Item -->
        <div
          :class="
            cn('flex items-center rounded-lg bg-blue-50 p-4 text-blue-700')
          "
        >
          <ReadOutlined :class="cn('mr-3 text-xl')" />
          <div>
            <div :class="cn('font-bold')">
              {{ $t('settings.migration.card.guide.help.title') }}
            </div>
            <a
              href="https://docs.stripe.com/payments/vault-and-forward"
              target="_blank"
              :class="cn('text-sm underline')"
            >
              {{ $t('settings.migration.card.guide.help.linkText') }}
            </a>
          </div>
        </div>
      </Card>

      <!-- Card 2: Ready to Migrate -->
      <Card :class="cn('w-full border-blue-100 bg-[#EFF4FF]')">
        <div :class="cn('flex flex-col items-center py-6 text-center')">
          <div
            :class="
              cn(
                'mb-4 flex h-16 w-16 items-center justify-center rounded-xl bg-blue-600 text-white shadow-lg shadow-blue-600/30',
              )
            "
          >
            <CreditCardOutlined :style="{ fontSize: '32px' }" />
          </div>
          <h2 :class="cn('mb-2 text-xl font-bold')">
            {{ $t('settings.migration.card.guide.ready.title') }}
          </h2>
          <p :class="cn('mb-8 text-gray-500')">
            {{ $t('settings.migration.card.guide.ready.desc') }}
          </p>

          <!-- Inner White Card -->
          <div
            :class="cn('w-full max-w-2xl rounded-xl bg-white p-6 shadow-sm')"
          >
            <div :class="cn('flex items-center justify-between border-b pb-6')">
              <div :class="cn('flex items-center gap-4')">
                <div
                  :class="
                    cn(
                      'flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-blue-600',
                    )
                  "
                >
                  <DatabaseOutlined :style="{ fontSize: '24px' }" />
                </div>
                <div :class="cn('text-left')">
                  <div :class="cn('text-2xl font-bold')">
                    <Skeleton
                      v-if="pageLoading"
                      :paragraph="{ rows: 0 }"
                      active
                      :title="{ width: 60 }"
                    />
                    <span v-else>{{ migrationData.totalCards }}</span>
                  </div>
                  <div :class="cn('text-sm text-gray-500')">
                    {{ $t('settings.migration.card.guide.ready.records') }}
                  </div>
                </div>
              </div>
              <div :class="cn('text-right')">
                <div :class="cn('text-sm text-gray-500')">
                  {{ $t('settings.migration.card.guide.ready.estimatedTime') }}
                </div>
                <div :class="cn('text-lg font-bold')">
                  <Skeleton
                    v-if="pageLoading"
                    :paragraph="{ rows: 0 }"
                    active
                    :title="{ width: 80 }"
                  />
                  <span v-else>
                    {{
                      $t('settings.migration.card.guide.ready.timeValue', {
                        minutes: migrationData.estimatedRemainingMinutes,
                      })
                    }}
                  </span>
                </div>
              </div>
            </div>
            <div :class="cn('grid grid-cols-3 gap-4 pt-6')">
              <!-- Security -->
              <div
                :class="cn('flex items-center gap-3 rounded-lg bg-gray-50 p-3')"
              >
                <SafetyCertificateOutlined :class="cn('text-blue-600')" />
                <div :class="cn('text-left')">
                  <div :class="cn('text-xs text-gray-500')">
                    {{
                      $t('settings.migration.card.guide.ready.security.label')
                    }}
                  </div>
                  <div :class="cn('text-sm font-medium')">
                    {{
                      $t('settings.migration.card.guide.ready.security.value')
                    }}
                  </div>
                </div>
              </div>
              <!-- Encryption -->
              <div
                :class="cn('flex items-center gap-3 rounded-lg bg-gray-50 p-3')"
              >
                <LockOutlined :class="cn('text-blue-600')" />
                <div :class="cn('text-left')">
                  <div :class="cn('text-xs text-gray-500')">
                    {{
                      $t('settings.migration.card.guide.ready.encryption.label')
                    }}
                  </div>
                  <div :class="cn('text-sm font-medium')">
                    {{
                      $t('settings.migration.card.guide.ready.encryption.value')
                    }}
                  </div>
                </div>
              </div>
              <!-- Status -->
              <div
                :class="cn('flex items-center gap-3 rounded-lg bg-gray-50 p-3')"
              >
                <CheckCircleFilled :class="cn('text-green-500')" />
                <div :class="cn('text-left')">
                  <div :class="cn('text-xs text-gray-500')">
                    {{ $t('settings.migration.card.guide.ready.status.label') }}
                  </div>
                  <div :class="cn('text-sm font-medium')">
                    {{ $t('settings.migration.card.guide.ready.status.value') }}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Card>
    </div>
  </div>
  <div v-else :class="cn('container mx-auto py-5')">
    <Skeleton active />
  </div>
</template>

<style scoped></style>
