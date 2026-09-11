import type { CustomerInfo } from '#/api/customer/model';
import type { ProductOption } from '#/api/product/model';

import { onMounted, ref, shallowRef } from 'vue';

import { customerList } from '#/api/customer';
import { productOptionList } from '#/api/product';

export function useProductAndProductSelect() {
  const productListRef = ref<ProductOption[]>([]);
  onMounted(async () => {
    const resp = await productOptionList();
    productListRef.value = resp.rows;
  });

  return {
    productListRef,
  };
}

export function useCustomerList() {
  const customers = shallowRef<CustomerInfo[]>([]);

  onMounted(async () => {
    const resp = await customerList({});
    customers.value = resp.rows;
  });

  return {
    customers,
  };
}
