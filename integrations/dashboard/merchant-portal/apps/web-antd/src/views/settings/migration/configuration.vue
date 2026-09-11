<script setup lang="ts">
import { useRoute } from 'vue-router';

import { cn } from '@vben/utils';

import { Card } from 'ant-design-vue';

import CardProgress from './card/card-progress.vue';
import CardResult from './card/card-result.vue';
import Guide from './card/guide.vue';
import Payment from './payment/payment.vue';
import Account from './steps/account.vue';
import DataInSync from './steps/data-in-sync.vue';
import Monitor from './steps/monitor.vue';
import Preview from './steps/preview.vue';
import StripeProduct from './steps/stripe-product.vue';
// import PaymentRollout from './card/payment-rollout.vue';

const route = useRoute();
const taskId = route.params.taskId as null | string;

const type = route.query.type as null | string;
</script>

<template>
  <div id="migration-config">
    <DataInSync v-if="taskId && type === 'result'" :task-id="taskId" />

    <div v-else :class="cn('container py-5')">
      <Card size="small" :bordered="false" :body-style="{ padding: '12px' }">
        <Account v-if="!taskId || type === 'connected'" :task-id="taskId" />
        <template v-else>
          <Preview v-if="type === 'preview'" :task-id="taskId" />
          <StripeProduct v-if="type === 'product-select'" :task-id="taskId" />
          <Monitor v-if="type === 'monitor'" :task-id="taskId" />
          <Guide v-if="type === 'syncCard'" :task-id="taskId" />
          <CardProgress v-if="type === 'cardProgress'" :task-id="taskId" />
          <CardResult v-if="type === 'cardResult'" :task-id="taskId" />
          <Payment v-if="type === 'orderMigration'" :task-id="taskId" />
          <!-- <PaymentRollout /> -->
        </template>
      </Card>
    </div>
  </div>
</template>
