<script setup lang="ts">
import type { Product } from '#/api/product/model';
import type { Price } from '#/api/product/price';

import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import {
  CopyOutlined,
  EllipsisOutlined,
  PlusOutlined,
} from '@ant-design/icons-vue';
import {
  Button,
  Card,
  Descriptions,
  DescriptionsItem,
  Dropdown,
  Image,
  Menu,
  MenuItem,
  Modal,
  Tag,
  Tooltip,
} from 'ant-design-vue';

import {
  archiveProduct,
  productDelete,
  productInfo,
  productUpdate,
} from '#/api/product';
import { LocalTimeTooltip, SectionTitle } from '#/components/common';
import { StripeTag } from '#/components/migration';
import { useCopy } from '#/utils/hooks';

import { priceDeleteConfirm } from '../common';
import PriceDrawer from '../components/price-drawer.vue';
import PriceTable from '../components/price-table.vue';
import ProductDrawer from '../components/product-drawer.vue';
import ProductSkeleton from './product-skeleton.vue';

const route = useRoute();
const router = useRouter();
const [ProductDrawerComp, drawerApi] = useVbenDrawer({
  connectedComponent: ProductDrawer,
});

const [PriceDrawerComp, priceDrawerApi] = useVbenDrawer({
  connectedComponent: PriceDrawer,
});

const productId = route.params.id as string;
const product = ref<Product>();

const taxCategoryMap = {
  DigitalGoodsOrService: $t('product.taxCategory.digital'),
  Ebook: $t('product.taxCategory.ebook'),
  SoftwareService: $t('product.taxCategory.saas'),
};

async function loadProductInfo() {
  const resp = await productInfo(productId);
  product.value = resp;
}

function handleEdit() {
  drawerApi.setData({ productId }).open();
}

async function handleEditPrice(item: Price) {
  priceDrawerApi
    .setData({
      priceId: item.priceId,
      defaultPrice: product.value?.defaultPrice,
      isEdit: true,
      productId,
    })
    .open();
}

async function handleAddPrice() {
  priceDrawerApi
    .setData({
      // defaultPrice: product.value?.defaultPrice,
      productId,
      isEdit: false,
    })
    .open();
}

async function handleDeletePrice(item: Price) {
  // Modal.confirm({
  //   title: $t('product.priceForm.deleteTip'),
  //   onOk: async () => {
  //     await priceDelete(item.priceId);
  //     await loadProductInfo();
  //   },
  // });
  priceDeleteConfirm(item, {
    async remoteCallback() {
      await loadProductInfo();
    },
  });
}

async function handleSubmit(values: any) {
  if (values.isDefaultPrice && values.priceId) {
    await productUpdate({
      productId,
      defaultPrice: values.priceId,
    });
  }
  await loadProductInfo();
}

async function handleDelete() {
  Modal.confirm({
    title: $t('product.deleteConfirm'),
    onOk: async () => {
      await productDelete(productId);
      router.replace('/product');
    },
  });
}

async function handleArchive() {
  if (!product.value) {
    return;
  }
  const content =
    product.value.isActive === '1'
      ? $t('product.archiveConfirm')
      : $t('product.unarchiveConfirm');
  Modal.confirm({
    title: $t('pages.common.tip'),
    content,
    onOk: async () => {
      await archiveProduct({
        productId,
        isActive: product.value!.isActive === '1' ? '0' : '1',
      });
      await loadProductInfo();
    },
  });
}

const handleDropdownClick = (e: any) => {
  switch (e.key) {
    case 'archive': {
      handleArchive();
      break;
    }
    case 'delete': {
      handleDelete();

      break;
    }
    case 'edit': {
      handleEdit();
      break;
    }
    // No default
  }
};

onMounted(loadProductInfo);

const { copyText } = useCopy();
</script>

<template>
  <div>
    <div v-if="product" class="container relative p-4">
      <Card size="small">
        <div
          :class="
            cn(
              'text-2xl font-bold',
              'flex items-center justify-between',
              'px-2',
            )
          "
        >
          <div class="flex flex-1 items-center gap-4">
            <Image :src="product.imageUrl" width="50px" class="rounded-[6px]" />

            <div class="flex flex-col">
              <div class="flex items-center gap-2">
                <span class="text-lg font-semibold text-[#1a1a1a]">
                  {{ product.name }}
                </span>
                <Tag v-if="product.isActive === '1'" color="blue">
                  {{ $t('product.active') }}
                </Tag>
                <Tag v-else color="red">
                  {{ $t('product.inactive') }}
                </Tag>

                <StripeTag v-if="product.mirroring" />
              </div>

              <div class="text-sm text-[#1a1a1a99]">
                {{ product.priceVoList.length }} {{ $t('product.prices') }}
              </div>
            </div>
          </div>
          <div class="flex flex-1 justify-end">
            <Dropdown placement="bottomRight" trigger="hover">
              <template #overlay>
                <Menu @click="handleDropdownClick">
                  <MenuItem key="edit">
                    {{ $t('pages.common.edit') }}
                  </MenuItem>
                  <MenuItem key="archive">
                    {{
                      product.isActive === '0'
                        ? $t('product.unarchive')
                        : $t('product.archive')
                    }}
                  </MenuItem>
                </Menu>
              </template>
              <Button v-if="!product.mirroring">
                <template #icon>
                  <EllipsisOutlined />
                </template>
              </Button>
            </Dropdown>
          </div>
        </div>
      </Card>

      <div class="mt-4 flex gap-[48px]">
        <div class="flex flex-1 flex-col gap-2">
          <div class="flex items-center justify-between">
            <SectionTitle>
              {{ $t('product.detail.prices') }}
            </SectionTitle>
            <a-button
              v-if="!product.mirroring"
              size="middle"
              @click="handleAddPrice"
            >
              <PlusOutlined />
            </a-button>
          </div>
          <div>
            <PriceTable
              :data="product.priceVoList"
              :default-price="product.defaultPrice"
              @delete="handleDeletePrice"
              @edit="handleEditPrice"
            />
          </div>
        </div>

        <div class="flex w-[260px] flex-col gap-2">
          <SectionTitle>
            {{ $t('product.detail.insights') }}
          </SectionTitle>
          <Card size="small" :bordered="false">
            <Descriptions :column="1" layout="vertical">
              <DescriptionsItem :label="$t('product.detail.productId')">
                <Tooltip placement="top" :title="$t('pages.common.copy')">
                  <div
                    :class="
                      cn(
                        'flex cursor-pointer items-center gap-1',
                        'rounded-[4px] border px-2 py-[4px]',
                        'font-semibold shadow-sm',
                        'text-[12px] hover:border-[#353A34]',
                      )
                    "
                    @click="copyText(product.productId)"
                  >
                    <CopyOutlined /> {{ product.productId }}
                  </div>
                </Tooltip>
              </DescriptionsItem>

              <DescriptionsItem :label="$t('product.detail.taxCategory')">
                {{
                  taxCategoryMap[
                    product.taxCategory as keyof typeof taxCategoryMap
                  ]
                }}
              </DescriptionsItem>

              <DescriptionsItem :label="$t('product.description')">
                {{ product.description }}
              </DescriptionsItem>

              <DescriptionsItem :label="$t('product.createdAt')">
                <LocalTimeTooltip :value="product.createTime" />
              </DescriptionsItem>

              <DescriptionsItem :label="$t('product.updatedAt')">
                <LocalTimeTooltip :value="product.updateTime ?? '-'" />
              </DescriptionsItem>
            </Descriptions>
          </Card>
        </div>
      </div>

      <ProductDrawerComp @reload="loadProductInfo()" />
      <PriceDrawerComp @submit="handleSubmit" />
    </div>
    <ProductSkeleton v-else class="container" />
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-descriptions-item-label) {
  @apply min-w-[100px] text-sm font-bold text-[#353A44];
}

:deep(.ant-descriptions-item-content) {
  @apply text-sm text-[#353A44];
}

:deep(.ant-descriptions-item) {
  padding-bottom: 12px !important;
}
</style>
