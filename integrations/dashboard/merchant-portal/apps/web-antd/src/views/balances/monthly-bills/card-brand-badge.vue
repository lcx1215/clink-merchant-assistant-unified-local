<script setup lang="ts">
import { paymentIcon } from '#/utils/payment';

withDefaults(
  defineProps<{
    brand?: string;
    last4?: string;
    responsive?: boolean;
    showBrand?: boolean;
  }>(),
  {
    brand: '',
    last4: '',
    showBrand: true,
  },
);
</script>

<template>
  <div
    class="card-brand-badge"
    :class="{ 'card-brand-badge--responsive': responsive }"
  >
    <div class="card-brand-badge__content">
      <span class="card-brand-badge__icon">
        <component :is="paymentIcon(brand ?? '')" />
      </span>
      <span v-if="showBrand" class="card-brand-badge__brand">
        {{ brand || '-' }}
      </span>
      <template v-if="last4">
        <span class="card-brand-badge__mask">****</span>
        <span class="card-brand-badge__last4">{{ last4 }}</span>
      </template>
    </div>
  </div>
</template>

<style scoped>
.card-brand-badge {
  display: inline-block;
  min-width: 0;
  vertical-align: middle;
}

.card-brand-badge--responsive {
  container-name: billing-card;
  container-type: inline-size;
  display: block;
  width: 100%;
}

.card-brand-badge__content {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  white-space: nowrap;
}

.card-brand-badge__icon,
.card-brand-badge__last4 {
  flex: none;
}

.card-brand-badge__icon {
  display: inline-flex;
}

.card-brand-badge__mask {
  color: #2f3440;
  letter-spacing: 0.1em;
}

@container billing-card (max-width: 220px) {
  .card-brand-badge__mask {
    display: none;
  }
}

@container billing-card (max-width: 160px) {
  .card-brand-badge__brand {
    display: none;
  }
}
</style>
