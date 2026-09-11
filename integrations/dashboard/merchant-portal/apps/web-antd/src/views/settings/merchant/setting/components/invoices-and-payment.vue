<script setup lang="ts">
import type { ColumnsType } from 'ant-design-vue/es/table';
import type { IPaymentInstrumentList } from '#/api/customer/model';

import { onMounted, reactive } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { MoreOutlined } from '@ant-design/icons-vue';
import { Table, Tag } from 'ant-design-vue';
import dayjs from 'dayjs';

import addPaymentMethodModal from './add-payment-method-modal.vue';
import PaymentMethod from './payment-method.vue';

const columns: ColumnsType = [
  {
    title: 'Invoice ID',
    dataIndex: 'invoiceId',
  },
  {
    title: 'Amount',
    dataIndex: 'amount',
  },
  {
    title: 'Cycle Details',
    dataIndex: 'cycleDetails',
  },
  {
    title: 'Status',
    dataIndex: 'status',
  },
  {
    title: 'Date Created',
    dataIndex: 'dateCreated',
  },
  {
    title: 'Action',
    dataIndex: 'action',
  },
];

const mockData = reactive<any[]>([]);

onMounted(() => {
  const statuses = ['paid', 'pending'];

  for (let i = 1; i <= 10; i++) {
    mockData.push({
      invoiceId: `inv-${i.toString().padStart(5, '0')}`,
      amount: `$${(Math.random() * 1000).toFixed(2)} USD`,
      cycleDetails: `Cycle ${Math.ceil(Math.random() * 12)} - ${Math.floor(Math.random() * 100) + 1}`,
      status: statuses[Math.floor(Math.random() * statuses.length)],
      dateCreated: dayjs()
        .subtract(Math.floor(Math.random() * 30), 'days')
        .format('YYYY-MM-DD HH:mm:ss'),
      action: 'View',
    });
  }
});

const cardList: Array<IPaymentInstrumentList & Record<string, unknown>> = [
  {
    paymentInstrumentId: 'pi_ea61a0gtawjg',
    paymentInstrumentType: 'card',
    cardNumber: null,
    cardLastFour: '6467',
    cardholderName: 'wjh',
    expiryYear: '2027',
    expiryMonth: '09',
    billingAddress:
      '{"city":"CA","country":"USA","line1":"456 Oak Avenue, Suite 202","line2":"San Francisco, CA","postalCode":"94107","status":null}',
    billingAddressJson: {
      city: 'CA',
      country: 'USA',
      line1: '456 Oak Avenue, Suite 202',
      line2: 'San Francisco, CA',
      postalCode: '94107',
      status: null,
      region: '',
    },
    cardType: 'Credit',
    issuerRegion: 'California, USA',
    issuerBank: 'Bank of San Francisco',
    cardScheme: 'Visa',
    extInfo: null,
    createdTime: null,
    keyName: 'wallet.pi.data.encryption.aes',
    keyVersion: '1.00',
    customerReference: null,
    tokenValue: null,
    customerId: null,
    channelCustomerReference: null,
    email: null,
    customerName: null,
  },
  {
    paymentInstrumentId: 'pi_ea61wfrcfepg',
    paymentInstrumentType: 'card',
    cardNumber: null,
    cardLastFour: '2346',
    cardholderName: 'wjh',
    expiryYear: '2026',
    expiryMonth: '10',
    billingAddress:
      '{"city":"IL","country":"USA","line1":"789 Pine Street, Apt 5C","line2":"Chicago, IL","postalCode":"60614","status":null}',
    billingAddressJson: {
      city: 'IL',
      country: 'USA',
      line1: '789 Pine Street, Apt 5C',
      line2: 'Chicago, IL',
      postalCode: '60614',
      status: null,
      region: '',
    },
    cardType: 'Credit',
    issuerRegion: 'California, USA',
    issuerBank: 'Bank of San Francisco',
    cardScheme: 'Mastercard',
    extInfo: null,
    createdTime: null,
    keyName: 'wallet.pi.data.encryption.aes',
    keyVersion: '1.00',
    customerReference: null,
    tokenValue: null,
    customerId: null,
    channelCustomerReference: null,
    email: null,
    customerName: null,
  },
  {
    paymentInstrumentId: 'pi_ea7xa1ge77l3',
    paymentInstrumentType: 'card',
    cardNumber: null,
    cardLastFour: '4242',
    cardholderName: 'wjh',
    expiryYear: '2029',
    expiryMonth: '03',
    billingAddress:
      '{"city":"Tokyo","country":"Japan","line1":"3-5-12 Higashi-Ikebukuro, Sunshine Tower 303","line2":"Toshima-ku, Tokyo","postalCode":"170-0013","status":"active"}',
    billingAddressJson: {
      city: 'Tokyo',
      country: 'Japan',
      line1: '3-5-12 Higashi-Ikebukuro, Sunshine Tower 303',
      line2: 'Toshima-ku, Tokyo',
      postalCode: '170-0013',
      status: 'active',
      region: '',
    },
    cardType: 'Credit',
    issuerRegion: 'Tokyo, Japan',
    issuerBank: 'Mitsubishi UFJ Financial Group',
    cardScheme: 'JCB',
    extInfo: null,
    createdTime: null,
    keyName: 'wallet.pi.data.encryption.aes',
    keyVersion: '1.00',
    customerReference: null,
    tokenValue: null,
    customerId: null,
    channelCustomerReference: null,
    email: null,
    customerName: null,
  },
  {
    paymentInstrumentId: 'pi_eofr8996zycb',
    paymentInstrumentType: 'card',
    cardNumber: null,
    cardLastFour: '1002',
    cardholderName: '大叔大婶',
    expiryYear: '2025',
    expiryMonth: '12',
    billingAddress:
      '{"city":"dsadsadas","country":"CA","line1":"dsadasdsa","line2":"dsadsa","postalCode":"123333","status":null,"region":"AB"}',
    billingAddressJson: {
      city: 'dsadsadas',
      country: 'CA',
      line1: 'dsadasdsa',
      line2: 'dsadsa',
      postalCode: '123333',
      status: null,
      region: 'AB',
    },
    cardType: 'debit',
    issuerRegion: 'USA',
    issuerBank: 'NORTHERN BANK &TRUST COMPANY',
    cardScheme: 'Mastercard',
    extInfo: null,
    createdTime: null,
    keyName: 'wallet.pi.data.encryption.aes',
    keyVersion: '1.00',
    customerReference: null,
    tokenValue: null,
    customerId: null,
    channelCustomerReference: null,
    email: null,
    customerName: null,
  },
];

const [AddPaymentMethodModal, modalApi] = useVbenModal({
  connectedComponent: addPaymentMethodModal,
});
function handleAdd() {
  modalApi.setData({}).open();
}
</script>

<template>
  <div class="mt-[24px] flex flex-col">
    <div class="flex flex-col rounded-[6px] border border-[#E7EBF3] p-[20px]">
      <div class="items-centert flex justify-between border-b pb-[20px]">
        <span class="text-[24px] font-semibold leading-[34px]">
          Your Payment Methods
        </span>
        <a-button type="primary" @click="handleAdd">Add</a-button>
      </div>
      <PaymentMethod :list="cardList" />
    </div>
    <div class="mt-[30px] flex flex-col rounded-[6px] border p-[24px]">
      <span class="text-[24px] font-semibold leading-[34px]">Invoice</span>
      <Table
        class="mt-[20px]"
        size="large"
        :data-source="mockData"
        :columns="columns"
        :pagination="false"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.dataIndex === 'status'">
            <Tag :color="record.status === 'paid' ? 'green' : 'red'">
              {{ record.status }}
            </Tag>
          </template>
          <template v-if="column.dataIndex === 'action'">
            <MoreOutlined class="rotate-90 cursor-pointer" />
          </template>
        </template>
      </Table>
    </div>
    <AddPaymentMethodModal />
  </div>
</template>

<style lang="scss" scoped></style>
