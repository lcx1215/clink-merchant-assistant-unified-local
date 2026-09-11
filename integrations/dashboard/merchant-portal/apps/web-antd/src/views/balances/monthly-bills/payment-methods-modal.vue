<script setup lang="ts">
import type { BillingAddressField } from './billing-address';
import type { CardFormField } from './card-validate';

import type {
  BillingCard,
  BillingCardCustomerVo,
} from '#/api/system/balance/billing/model';

import { computed, onBeforeUnmount, reactive, ref } from 'vue';

import { useAccess } from '@vben/access';
import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { CalendarOutlined, MoreOutlined } from '@ant-design/icons-vue';
import {
  Button,
  Descriptions,
  DescriptionsItem,
  Dropdown,
  Empty,
  Form,
  FormItem,
  Input,
  Menu,
  MenuItem,
  message,
  Modal,
  Spin,
  Tag,
} from 'ant-design-vue';

import {
  addBillingCard,
  deleteBillingCard,
  getBillingCardDetail,
  getBillingCardList,
  getBillingCardPublicKey,
  getBillingCustomerInfo,
  refreshBillingCard,
  setDefaultBillingCard,
  updateBillingCard,
  updateBillingInfo,
} from '#/api/system/balance/billing';
import AmexIcon from '#/assets/card/amex.svg';
import CardIcon from '#/assets/card/card.svg';
import DinersIcon from '#/assets/card/diners.svg';
import DiscoverIcon from '#/assets/card/discover.svg';
import JcbIcon from '#/assets/card/jcb.svg';
import MastercardIcon from '#/assets/card/master.svg';
import VisaIcon from '#/assets/card/visa.svg';
import CvvIcon from '#/assets/cvv_card.png';
import CvvTipBack from '#/assets/cvv_tip_1.png';
import CvvTipFront from '#/assets/cvv_tip_2.png';
import UnionPayIcon from '#/assets/payment/union-pay.png';

import {
  createBillingAddress,
  formatBillingAddress,
  getBillingAddressFieldErrors,
  isBillingAddressComplete,
  normalizeBillingAddress,
} from './billing-address';
import BillingAddressFields from './billing-address-fields.vue';
import { pollBindResult, requirePaymentExecutionId } from './card-bind-poll';
import CardBrandBadge from './card-brand-badge.vue';
import { assembleAddCardParams } from './card-encrypt';
import {
  CARD_EXPIRY_FORMAT,
  detectScheme,
  formatExpiryInput,
  sanitizeCardholderName,
  validateCardField,
} from './card-validate';
import ThreeDsModal from './three-ds-modal.vue';

const emit = defineEmits<{
  billingCardChange: [];
}>();

const { hasAccessByCodes } = useAccess();

const cards = ref<BillingCard[]>([]);
const billingInfo = ref<BillingCardCustomerVo>();
// 编辑态：当前正在编辑账单地址的卡 id
const editingId = ref<string>();
const editForm = ref(createBillingAddress());
const showAddForm = ref(false);
const cardholderNameComposing = ref(false);
const cvvHelpOpen = ref(false);
const addForm = reactive({
  cardNumber: '',
  cardholderName: '',
  expiry: '',
  cvv: '',
  address: createBillingAddress(),
});

interface AddFormErrors {
  cardNumber?: string;
  cardholderName?: string;
  cvv?: string;
  expiry?: string;
}

const addFormErrors = reactive<AddFormErrors>({});
const addAddressErrors = reactive<Partial<Record<BillingAddressField, string>>>(
  {},
);

// Billing Info 编辑态
const editingInfo = ref(false);
const infoNameComposing = ref(false);
const infoForm = reactive({
  name: '',
  phoneNumber: '',
  billingAddressJson: createBillingAddress(),
});
const infoFormErrors = reactive<{ name?: string }>({});
const infoAddressErrors = reactive<
  Partial<Record<BillingAddressField, string>>
>({});
// 加卡提交中，仅锁定新增卡区域。
const addSubmitting = ref(false);
const editLoading = ref(false);
const editSubmitting = ref(false);
const infoSubmitting = ref(false);
// 当前绑卡轮询控制器：关闭 3DS 或父弹窗时只停止前端等待，不取消后端执行单。
const threeDsModalRef = ref<InstanceType<typeof ThreeDsModal> | null>(null);
let activeBindController: AbortController | undefined;
let activeLoadController: AbortController | undefined;
let editRequestSequence = 0;

const rotatingCardIcons = [JcbIcon, AmexIcon, DiscoverIcon, DinersIcon];
const rotatingCardIconIndex = ref(0);
const cardSchemeIcons: Record<string, string> = {
  amex: AmexIcon,
  diners: DinersIcon,
  discover: DiscoverIcon,
  jcb: JcbIcon,
  mastercard: MastercardIcon,
  unionpay: UnionPayIcon,
  visa: VisaIcon,
};
const addCardDigits = computed(() => addForm.cardNumber.replaceAll(/\D/g, ''));
const showCandidateCardIcons = computed(() => addCardDigits.value.length < 6);
const detectedAddCardIcon = computed(() => {
  const scheme = detectScheme(addCardDigits.value);
  return (scheme && cardSchemeIcons[scheme.type]) || CardIcon;
});
const rotatingCardIcon = computed(
  () => rotatingCardIcons[rotatingCardIconIndex.value] ?? CardIcon,
);
const cardIconRotationTimer = globalThis.setInterval(() => {
  rotatingCardIconIndex.value =
    (rotatingCardIconIndex.value + 1) % rotatingCardIcons.length;
}, 3000);

onBeforeUnmount(() => {
  globalThis.clearInterval(cardIconRotationTimer);
});

function clearErrorRecord(record: object) {
  for (const key of Object.keys(record)) {
    Reflect.deleteProperty(record, key);
  }
}

const addressRequiredMessageKeys: Record<BillingAddressField, string> = {
  city: 'cityRequired',
  country: 'countryRequired',
  line1: 'line1Required',
  postalCode: 'postalCodeRequired',
  region: 'regionRequired',
};

function buildAddressErrorMessages(
  address: Parameters<typeof getBillingAddressFieldErrors>[0],
) {
  const result: Partial<Record<BillingAddressField, string>> = {};
  const errors = getBillingAddressFieldErrors(address);
  for (const [field, reason] of Object.entries(errors) as [
    BillingAddressField,
    'maxLength' | 'required',
  ][]) {
    const messageKey =
      reason === 'maxLength'
        ? 'postalCodeTooLong'
        : addressRequiredMessageKeys[field];
    result[field] = $t(`balance.monthlyBills.payment.form.${messageKey}`);
  }
  return result;
}

function clearAddressError(
  errors: Partial<Record<BillingAddressField, string>>,
  field: 'all' | BillingAddressField,
) {
  if (field === 'all') {
    clearErrorRecord(errors);
    return;
  }
  Reflect.deleteProperty(errors, field);
}

function getCardFieldError(field: CardFormField) {
  const value = addForm[field];
  if (!value.trim()) {
    const requiredMessageKey: Record<CardFormField, string> = {
      cardNumber: 'cardNumberRequired',
      cvv: 'cvvRequired',
      expiry: 'expiryRequired',
    };
    return $t(`balance.monthlyBills.payment.form.${requiredMessageKey[field]}`);
  }
  const error = validateCardField(field, addForm, CARD_EXPIRY_FORMAT);
  return error
    ? $t(`balance.monthlyBills.payment.form.${error.messageKey}`)
    : undefined;
}

function validateAddFormFields() {
  clearErrorRecord(addFormErrors);
  clearErrorRecord(addAddressErrors);
  for (const field of ['cardNumber', 'expiry', 'cvv'] as const) {
    const error = getCardFieldError(field);
    if (error) {
      addFormErrors[field] = error;
    }
  }
  if (!addForm.cardholderName.trim()) {
    addFormErrors.cardholderName = $t(
      'balance.monthlyBills.payment.form.cardholderNameRequired',
    );
  }
  Object.assign(addAddressErrors, buildAddressErrorMessages(addForm.address));
  return (
    Object.keys(addFormErrors).length === 0 &&
    Object.keys(addAddressErrors).length === 0
  );
}

function validateInfoFormFields() {
  clearErrorRecord(infoFormErrors);
  clearErrorRecord(infoAddressErrors);
  infoForm.name = sanitizeCardholderName(infoForm.name);
  if (!infoForm.name.trim()) {
    infoFormErrors.name = $t(
      'balance.monthlyBills.payment.billingInfo.nameRequired',
    );
  }
  Object.assign(
    infoAddressErrors,
    buildAddressErrorMessages(infoForm.billingAddressJson),
  );
  return (
    Object.keys(infoFormErrors).length === 0 &&
    Object.keys(infoAddressErrors).length === 0
  );
}

function cancelActiveBind() {
  activeBindController?.abort();
  activeBindController = undefined;
  threeDsModalRef.value?.close();
}

function cancelActiveLoad() {
  activeLoadController?.abort();
  activeLoadController = undefined;
  modalApi.modalLoading(false);
}

function isActiveLoad(controller: AbortController) {
  return activeLoadController === controller && !controller.signal.aborted;
}

async function loadCards() {
  const list = await getBillingCardList();
  cards.value = list.filter((card) => !card.disabled);
}

async function loadBillingInfo() {
  billingInfo.value = await getBillingCustomerInfo();
}

async function loadData() {
  cancelActiveLoad();
  const controller = new AbortController();
  activeLoadController = controller;
  modalApi.modalLoading(true);

  const cardsPromise = getBillingCardList({ signal: controller.signal });
  const billingInfoPromise = getBillingCustomerInfo({
    signal: controller.signal,
  });

  // Billing Info 独立加载，避免接口延迟时阻塞卡列表和整个弹窗。
  void billingInfoPromise
    .then((info) => {
      if (isActiveLoad(controller)) {
        billingInfo.value = info;
      }
    })
    .catch(() => {
      // 非取消类错误由请求层统一提示；这里仅阻止未处理的 Promise 拒绝。
    });

  void Promise.allSettled([cardsPromise, billingInfoPromise]).then(() => {
    if (activeLoadController === controller) {
      activeLoadController = undefined;
    }
  });

  try {
    const list = await cardsPromise;
    if (isActiveLoad(controller)) {
      cards.value = list.filter((card) => !card.disabled);
    }
  } catch {
    // 非取消类错误由请求层统一提示；关闭弹窗触发的取消无需额外提示。
  } finally {
    if (isActiveLoad(controller)) {
      modalApi.modalLoading(false);
    }
  }
}

const [BasicModal, modalApi] = useVbenModal({
  fullscreenButton: false,
  showConfirmButton: false,
  cancelText: $t('balance.monthlyBills.payment.cancel'),
  onOpenChange: (isOpen) => {
    if (!isOpen) {
      cancelActiveLoad();
      return;
    }
    void loadData();
  },
  onClosed() {
    cancelActiveLoad();
    cancelActiveBind();
    resetAddForm();
    cards.value = [];
    billingInfo.value = undefined;
    editingId.value = undefined;
    editLoading.value = false;
    showAddForm.value = false;
    editingInfo.value = false;
    cvvHelpOpen.value = false;
    clearErrorRecord(infoFormErrors);
    clearErrorRecord(infoAddressErrors);
  },
});

// 编辑：先读详情接口中的解密地址，再通过 PUT /platform/billingCard/{id} 保存
async function startEdit(card: BillingCard) {
  if (editLoading.value || editSubmitting.value) {
    return;
  }
  const cardId = card.paymentInstrumentId;
  const requestSequence = ++editRequestSequence;
  editingId.value = cardId;
  editForm.value = createBillingAddress();
  editLoading.value = true;
  try {
    const detail = await getBillingCardDetail(cardId);
    if (requestSequence !== editRequestSequence || editingId.value !== cardId) {
      return;
    }
    if (!detail) {
      editingId.value = undefined;
      return;
    }
    editForm.value = createBillingAddress(detail.billingAddressJson);
  } catch {
    if (requestSequence === editRequestSequence) {
      editingId.value = undefined;
    }
  } finally {
    if (requestSequence === editRequestSequence) {
      editLoading.value = false;
    }
  }
}

async function saveEdit(card: BillingCard) {
  if (!isBillingAddressComplete(editForm.value)) {
    message.warning($t('balance.monthlyBills.payment.form.addressRequired'));
    return;
  }
  editSubmitting.value = true;
  try {
    await updateBillingCard(card.paymentInstrumentId, {
      billingAddressJson: normalizeBillingAddress(editForm.value),
    });
    editingId.value = undefined;
    await loadCards();
  } finally {
    editSubmitting.value = false;
  }
}

function cancelEdit() {
  editRequestSequence += 1;
  editingId.value = undefined;
  editForm.value = createBillingAddress();
  editLoading.value = false;
  editSubmitting.value = false;
}

function formatCardExpiry(card: BillingCard) {
  const month = card.expiryMonth?.trim();
  const year = card.expiryYear?.trim();
  return month && year ? `${month.padStart(2, '0')}/${year}` : '-';
}

function handleSetDefault(card: BillingCard) {
  if (card.isDefault) {
    return;
  }
  Modal.confirm({
    title: $t('balance.monthlyBills.payment.setDefaultConfirmTitle'),
    content: $t('balance.monthlyBills.payment.setDefaultConfirmContent'),
    onOk: async () => {
      await setDefaultBillingCard(card.paymentInstrumentId);
      emit('billingCardChange');
      await loadCards();
    },
  });
}

function handleDelete(card: BillingCard) {
  if (card.isDefault) {
    return;
  }
  Modal.confirm({
    title: $t('balance.monthlyBills.payment.deleteConfirmTitle'),
    content: $t('balance.monthlyBills.payment.deleteConfirmContent'),
    okButtonProps: { danger: true },
    onOk: async () => {
      await deleteBillingCard(card.paymentInstrumentId);
      emit('billingCardChange');
      await loadCards();
    },
  });
}

// 普通绑卡最多轮询 6 次；3DS 由后端终态或用户主动取消结束，不用固定时间中断银行验证。
const POLL_MAX = 6;

function handleThreeDsCancel() {
  cancelActiveBind();
}

function handleCardNumberInput(value: string) {
  const digits = value.replaceAll(/\D/g, '').slice(0, 19);
  addForm.cardNumber = digits.replaceAll(/(\d{4})(?=\d)/g, '$1 ').trim();
  Reflect.deleteProperty(addFormErrors, 'cardNumber');
  Reflect.deleteProperty(addFormErrors, 'cvv');
}

function handleExpiryInput(value: string) {
  addForm.expiry = formatExpiryInput(value);
  Reflect.deleteProperty(addFormErrors, 'expiry');
}

function handleCvvInput(value: string) {
  addForm.cvv = value.replaceAll(/\D/g, '').slice(0, 4);
  Reflect.deleteProperty(addFormErrors, 'cvv');
}

function handleCardholderNameInput(value: string) {
  addForm.cardholderName = sanitizeCardholderName(
    value,
    cardholderNameComposing.value,
  );
  Reflect.deleteProperty(addFormErrors, 'cardholderName');
}

function handleCardholderCompositionEnd() {
  cardholderNameComposing.value = false;
  addForm.cardholderName = sanitizeCardholderName(addForm.cardholderName);
  Reflect.deleteProperty(addFormErrors, 'cardholderName');
}

function toggleAddForm() {
  if (addSubmitting.value) {
    return;
  }
  if (showAddForm.value) {
    resetAddForm();
  }
  showAddForm.value = !showAddForm.value;
}

function cancelAddForm() {
  if (addSubmitting.value) {
    return;
  }
  resetAddForm();
  showAddForm.value = false;
}

async function handleSaveNewCard() {
  if (addSubmitting.value || !validateAddFormFields()) {
    return;
  }
  const bindController = new AbortController();
  activeBindController?.abort();
  activeBindController = bindController;
  addSubmitting.value = true;
  try {
    const publicKeyInfo = await getBillingCardPublicKey();
    const params = assembleAddCardParams(
      {
        cardNumber: addForm.cardNumber,
        cardholderName: addForm.cardholderName,
        expiry: addForm.expiry,
        cvv: addForm.cvv,
        billingAddressJson: normalizeBillingAddress(addForm.address),
      },
      publicKeyInfo,
      CARD_EXPIRY_FORMAT,
    );
    const {
      paymentExecutionId: rawPaymentExecutionId,
      channelPaymentResponse,
    } = await addBillingCard(params);
    if (bindController.signal.aborted) {
      return;
    }
    let paymentExecutionId: string;
    try {
      paymentExecutionId = requirePaymentExecutionId(rawPaymentExecutionId);
    } catch (error) {
      console.error(error);
      message.error($t('balance.monthlyBills.payment.bindFailed'));
      return;
    }
    // 渠道要求 3DS：打开 iframe 让用户完成银行验证；结果仍由轮询 refresh 判定
    const action = channelPaymentResponse?.action;
    const need3ds = Boolean(action?.redirectUrl);
    if (need3ds && action) {
      try {
        threeDsModalRef.value?.open(action);
      } catch (error) {
        console.error(error);
        message.error($t('balance.monthlyBills.payment.bindFailed'));
        return;
      }
    }
    const result = await pollBindResult({
      maxAttempts: need3ds ? undefined : POLL_MAX,
      refresh: async () => {
        const response = await refreshBillingCard(paymentExecutionId);
        return response.status;
      },
      signal: bindController.signal,
    });
    switch (result) {
      case 'canceled': {
        return;
      }
      case 'failed': {
        message.error($t('balance.monthlyBills.payment.bindFailed'));
        break;
      }
      // 超时未出终态：绑卡仍可能在后台完成，提示稍后刷新查看
      case 'pending': {
        message.info($t('balance.monthlyBills.payment.bindPending'));
        resetAddForm();
        showAddForm.value = false;
        break;
      }
      case 'success': {
        message.success($t('pages.common.success'));
        resetAddForm();
        showAddForm.value = false;
        emit('billingCardChange');
        break;
      }
    }
    await loadCards();
  } finally {
    if (activeBindController === bindController) {
      activeBindController = undefined;
    }
    threeDsModalRef.value?.close();
    addSubmitting.value = false;
  }
}

function resetAddForm() {
  addForm.cardNumber = '';
  addForm.cardholderName = '';
  addForm.expiry = '';
  addForm.cvv = '';
  addForm.address = createBillingAddress();
  clearErrorRecord(addFormErrors);
  clearErrorRecord(addAddressErrors);
}

function startEditInfo() {
  if (!billingInfo.value) {
    return;
  }
  infoForm.name = sanitizeCardholderName(billingInfo.value.name ?? '');
  infoForm.phoneNumber = billingInfo.value.phoneNumber ?? '';
  infoForm.billingAddressJson = createBillingAddress(
    billingInfo.value.billingAddressJson,
  );
  clearErrorRecord(infoFormErrors);
  clearErrorRecord(infoAddressErrors);
  editingInfo.value = true;
}

function cancelEditInfo() {
  editingInfo.value = false;
  infoForm.billingAddressJson = createBillingAddress();
  clearErrorRecord(infoFormErrors);
  clearErrorRecord(infoAddressErrors);
}

function handleInfoNameInput(value: string) {
  infoForm.name = sanitizeCardholderName(value, infoNameComposing.value);
  Reflect.deleteProperty(infoFormErrors, 'name');
}

function handleInfoNameCompositionEnd() {
  infoNameComposing.value = false;
  infoForm.name = sanitizeCardholderName(infoForm.name);
  Reflect.deleteProperty(infoFormErrors, 'name');
}

function openCvvHelp() {
  if (!addSubmitting.value) {
    cvvHelpOpen.value = true;
  }
}

async function saveInfo() {
  if (!billingInfo.value?.customerId) {
    return;
  }
  if (infoSubmitting.value || !validateInfoFormFields()) {
    return;
  }
  infoSubmitting.value = true;
  try {
    await updateBillingInfo({
      customerId: billingInfo.value.customerId,
      name: infoForm.name.trim(),
      phoneNumber: infoForm.phoneNumber.trim(),
      billingAddressJson: normalizeBillingAddress(infoForm.billingAddressJson),
    });
    await loadBillingInfo();
    editingInfo.value = false;
  } finally {
    infoSubmitting.value = false;
  }
}

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;
</script>
<template>
  <BasicModal
    class="w-[820px]"
    :title="$t('balance.monthlyBills.payment.title')"
  >
    <!-- 卡列表 -->
    <div v-if="cards.length > 0" class="flex flex-col gap-3">
      <div
        v-for="card in cards"
        :key="card.paymentInstrumentId"
        class="rounded-lg border border-[#e3e7ee] bg-[#fafbfc] px-4 py-3"
      >
        <div class="flex items-center justify-between gap-3">
          <div class="flex min-w-0 items-center gap-3">
            <CardBrandBadge :brand="card.cardScheme ?? ''" />
            <span class="tracking-widest text-[#2f3440]">****</span>
            <span>{{ card.cardLastFour }}</span>
            <Tag v-if="card.isDefault" class="ml-1">
              {{ $t('balance.monthlyBills.payment.default') }}
            </Tag>
          </div>

          <div class="flex shrink-0 items-center gap-3">
            <span class="whitespace-nowrap text-sm text-[#5b6270]">
              {{ $t('balance.monthlyBills.payment.expires') }}:
              {{ formatCardExpiry(card) }}
            </span>
            <Dropdown
              v-if="
                hasAccessByCodes(['portal:billingCard:edit']) ||
                hasAccessByCodes(['portal:billingCard:remove'])
              "
              :trigger="['click']"
            >
              <Button type="text" :icon="null" class="!size-8 !p-0">
                <MoreOutlined class="rotate-90" />
              </Button>
              <template #overlay>
                <Menu>
                  <MenuItem
                    v-if="hasAccessByCodes(['portal:billingCard:edit'])"
                    key="default"
                    :disabled="card.isDefault"
                    @click="handleSetDefault(card)"
                  >
                    {{ $t('balance.monthlyBills.payment.setDefault') }}
                  </MenuItem>
                  <MenuItem
                    v-if="hasAccessByCodes(['portal:billingCard:edit'])"
                    key="edit"
                    :disabled="editLoading || editSubmitting"
                    @click="startEdit(card)"
                  >
                    {{ $t('balance.monthlyBills.payment.edit') }}
                  </MenuItem>
                  <MenuItem
                    v-if="hasAccessByCodes(['portal:billingCard:remove'])"
                    key="delete"
                    danger
                    :disabled="card.isDefault"
                    @click="handleDelete(card)"
                  >
                    {{ $t('balance.monthlyBills.payment.delete') }}
                  </MenuItem>
                </Menu>
              </template>
            </Dropdown>
          </div>
        </div>

        <!-- 编辑卡：卡信息只读，仅提交 billingAddressJson -->
        <div
          v-if="editingId === card.paymentInstrumentId"
          class="mt-3 border-t border-[#eef1f5] pt-3"
        >
          <div class="mb-3 text-base text-[#303642]">
            {{ $t('balance.monthlyBills.payment.updatePaymentMethodTitle') }}
          </div>
          <Form layout="vertical">
            <div
              class="mb-4 grid grid-cols-1 gap-4 text-sm text-[#303642] sm:grid-cols-3"
            >
              <div>
                <div class="mb-1 text-[#868b94]">
                  {{ $t('balance.monthlyBills.payment.form.cardInformation') }}
                </div>
                <div class="flex items-center gap-2">
                  <CardBrandBadge :brand="card.cardScheme ?? ''" />
                  <span>**** {{ card.cardLastFour }}</span>
                </div>
              </div>
              <div>
                <div class="mb-1 text-[#868b94]">
                  {{ $t('balance.monthlyBills.payment.form.cardholderName') }}
                </div>
                <div>{{ card.cardholderName || '-' }}</div>
              </div>
              <div>
                <div class="mb-1 text-[#868b94]">
                  {{ $t('balance.monthlyBills.payment.expires') }}
                </div>
                <div>{{ formatCardExpiry(card) }}</div>
              </div>
            </div>
            <Spin v-if="editLoading" class="block py-8 text-center" />
            <template v-else>
              <FormItem
                required
                :label="$t('balance.monthlyBills.payment.form.billingAddress')"
              >
                <BillingAddressFields
                  v-model="editForm"
                  :disabled="editSubmitting"
                />
              </FormItem>
              <div class="flex justify-end gap-2">
                <Button :disabled="editSubmitting" @click="cancelEdit">
                  {{ $t('balance.monthlyBills.payment.cancel') }}
                </Button>
                <Button
                  type="primary"
                  :loading="editSubmitting"
                  @click="saveEdit(card)"
                >
                  {{ $t('balance.monthlyBills.payment.save') }}
                </Button>
              </div>
            </template>
          </Form>
        </div>
      </div>
    </div>
    <Empty v-else :image="simpleImage" />

    <!-- 添加支付方式 -->
    <Button
      v-access:code="['portal:billingCard:add']"
      type="link"
      class="!px-0"
      :disabled="addSubmitting"
      @click="toggleAddForm"
    >
      + {{ $t('balance.monthlyBills.payment.add') }}
    </Button>
    <div
      v-if="showAddForm"
      class="mt-2 rounded border border-[#e3e7ee] bg-[#fafbfc] p-4"
    >
      <Form class="mx-auto max-w-[380px]" layout="vertical" autocomplete="off">
        <FormItem
          required
          :label="$t('balance.monthlyBills.payment.form.cardInformation')"
        >
          <Input
            :value="addForm.cardNumber"
            :disabled="addSubmitting"
            inputmode="numeric"
            :maxlength="23"
            placeholder="1234 1234 1234 1234"
            class="!rounded-b-none"
            :status="addFormErrors.cardNumber ? 'error' : undefined"
            allow-clear
            @update:value="handleCardNumberInput"
          >
            <template #suffix>
              <div
                class="pointer-events-none flex select-none items-center gap-1"
              >
                <template v-if="showCandidateCardIcons">
                  <img class="h-5 w-8" :src="VisaIcon" alt="Visa" />
                  <img class="h-5 w-8" :src="MastercardIcon" alt="Mastercard" />
                  <img
                    :key="rotatingCardIcon"
                    class="h-5 w-8"
                    :src="rotatingCardIcon"
                    alt="Card network"
                  />
                </template>
                <img
                  v-else
                  class="h-5 w-8"
                  :src="detectedAddCardIcon"
                  alt="Card network"
                />
              </div>
            </template>
          </Input>
          <div
            v-if="addFormErrors.cardNumber"
            class="mt-1 text-xs text-[#ff4d4f]"
          >
            {{ addFormErrors.cardNumber }}
          </div>
          <div class="-mt-px grid grid-cols-2">
            <div>
              <Input
                :value="addForm.expiry"
                :disabled="addSubmitting"
                name="cc-exp"
                autocomplete="off"
                inputmode="numeric"
                :maxlength="7"
                :placeholder="$t('balance.monthlyBills.payment.form.expiry')"
                class="!rounded-r-none !rounded-t-none"
                :status="addFormErrors.expiry ? 'error' : undefined"
                allow-clear
                @update:value="handleExpiryInput"
              >
                <template #suffix>
                  <CalendarOutlined class="text-black/25" />
                </template>
              </Input>
              <div
                v-if="addFormErrors.expiry"
                class="mt-1 text-xs text-[#ff4d4f]"
              >
                {{ addFormErrors.expiry }}
              </div>
            </div>
            <div class="-ml-px">
              <Input
                :value="addForm.cvv"
                :disabled="addSubmitting"
                name="cc-csc"
                autocomplete="new-password"
                type="password"
                inputmode="numeric"
                :maxlength="4"
                :placeholder="$t('balance.monthlyBills.payment.form.cvv')"
                class="!rounded-l-none !rounded-t-none"
                :status="addFormErrors.cvv ? 'error' : undefined"
                allow-clear
                @update:value="handleCvvInput"
              >
                <template #suffix>
                  <button
                    type="button"
                    class="flex size-[18px] items-center justify-center border-0 bg-transparent p-0 disabled:cursor-not-allowed disabled:opacity-50"
                    :aria-label="
                      $t('balance.monthlyBills.payment.cvvHelp.open')
                    "
                    :disabled="addSubmitting"
                    @click.stop="openCvvHelp"
                  >
                    <img :src="CvvIcon" alt="" class="size-[18px]" />
                  </button>
                </template>
              </Input>
              <div v-if="addFormErrors.cvv" class="mt-1 text-xs text-[#ff4d4f]">
                {{ addFormErrors.cvv }}
              </div>
            </div>
          </div>
        </FormItem>

        <FormItem
          required
          :help="addFormErrors.cardholderName"
          :label="$t('balance.monthlyBills.payment.form.cardholderName')"
          :validate-status="addFormErrors.cardholderName ? 'error' : undefined"
        >
          <Input
            :value="addForm.cardholderName"
            :disabled="addSubmitting"
            :placeholder="
              $t('balance.monthlyBills.payment.form.cardholderName')
            "
            :status="addFormErrors.cardholderName ? 'error' : undefined"
            allow-clear
            @compositionstart="cardholderNameComposing = true"
            @compositionend="handleCardholderCompositionEnd"
            @update:value="handleCardholderNameInput"
          />
        </FormItem>

        <FormItem
          required
          :label="$t('balance.monthlyBills.payment.form.billingAddress')"
        >
          <BillingAddressFields
            v-model="addForm.address"
            connected
            :disabled="addSubmitting"
            :errors="addAddressErrors"
            @field-change="clearAddressError(addAddressErrors, $event)"
          />
        </FormItem>

        <div class="flex justify-end gap-2">
          <Button :disabled="addSubmitting" @click="cancelAddForm">
            {{ $t('balance.monthlyBills.payment.cancel') }}
          </Button>
          <Button
            type="primary"
            :loading="addSubmitting"
            @click="handleSaveNewCard"
          >
            {{ $t('balance.monthlyBills.payment.save') }}
          </Button>
        </div>
      </Form>
    </div>

    <!-- Billing Info -->
    <div v-if="billingInfo" class="mt-6 border-t border-[#e3e7ee] pt-6">
      <div class="mb-5 text-lg text-[#303642]">
        {{ $t('balance.monthlyBills.payment.billingInfo.title') }}
      </div>

      <!-- 只读视图 -->
      <template v-if="!editingInfo">
        <Descriptions
          :column="2"
          size="small"
          :label-style="{ color: '#868b94', width: '110px' }"
          :content-style="{ color: '#303642' }"
        >
          <DescriptionsItem
            :label="$t('balance.monthlyBills.payment.billingInfo.name')"
          >
            {{ billingInfo.name || '-' }}
          </DescriptionsItem>
          <DescriptionsItem
            :label="$t('balance.monthlyBills.payment.billingInfo.address')"
          >
            {{ formatBillingAddress(billingInfo.billingAddressJson) }}
          </DescriptionsItem>
          <DescriptionsItem
            :label="$t('balance.monthlyBills.payment.billingInfo.email')"
          >
            {{ billingInfo.email || '-' }}
          </DescriptionsItem>
          <DescriptionsItem
            :label="$t('balance.monthlyBills.payment.billingInfo.phone')"
          >
            {{ billingInfo.phoneNumber || '-' }}
          </DescriptionsItem>
        </Descriptions>
        <Button
          v-access:code="['portal:billingCard:edit']"
          type="link"
          class="!mt-2 !px-0"
          @click="startEditInfo"
        >
          {{ $t('balance.monthlyBills.payment.billingInfo.update') }}
        </Button>
      </template>

      <!-- 编辑表单：邮箱只读，名称/地址/手机号可更新 -->
      <Form v-else layout="vertical">
        <div class="grid grid-cols-1 gap-3">
          <FormItem
            required
            :help="infoFormErrors.name"
            :label="$t('balance.monthlyBills.payment.billingInfo.name')"
            :validate-status="infoFormErrors.name ? 'error' : undefined"
          >
            <Input
              :value="infoForm.name"
              :disabled="infoSubmitting"
              :status="infoFormErrors.name ? 'error' : undefined"
              allow-clear
              @compositionstart="infoNameComposing = true"
              @compositionend="handleInfoNameCompositionEnd"
              @update:value="handleInfoNameInput"
            />
          </FormItem>
          <FormItem
            :label="$t('balance.monthlyBills.payment.billingInfo.email')"
          >
            <Input :value="billingInfo.email" disabled />
          </FormItem>
          <FormItem
            required
            :label="$t('balance.monthlyBills.payment.billingInfo.address')"
          >
            <BillingAddressFields
              v-model="infoForm.billingAddressJson"
              :disabled="infoSubmitting"
              :errors="infoAddressErrors"
              @field-change="clearAddressError(infoAddressErrors, $event)"
            />
          </FormItem>
          <FormItem
            :label="$t('balance.monthlyBills.payment.billingInfo.phone')"
          >
            <Input
              v-model:value="infoForm.phoneNumber"
              :disabled="infoSubmitting"
              allow-clear
            />
          </FormItem>
        </div>
        <div class="flex justify-end gap-2">
          <Button :disabled="infoSubmitting" @click="cancelEditInfo">
            {{ $t('balance.monthlyBills.payment.cancel') }}
          </Button>
          <Button type="primary" :loading="infoSubmitting" @click="saveInfo">
            {{ $t('balance.monthlyBills.payment.save') }}
          </Button>
        </div>
      </Form>
    </div>

    <Modal
      v-model:open="cvvHelpOpen"
      :width="650"
      centered
      :footer="null"
      :title="$t('balance.monthlyBills.payment.cvvHelp.title')"
    >
      <div class="flex gap-[26px] px-[30px] py-[21px]">
        <div class="flex flex-1 select-none flex-col gap-5">
          <span>
            {{ $t('balance.monthlyBills.payment.cvvHelp.standardDescription') }}
          </span>
          <img
            :src="CvvTipBack"
            :alt="$t('balance.monthlyBills.payment.cvvHelp.standardImageAlt')"
            class="w-full"
          />
          <span>
            {{ $t('balance.monthlyBills.payment.cvvHelp.standardTitle') }}
          </span>
        </div>
        <div class="flex flex-1 select-none flex-col gap-5">
          <span>
            {{ $t('balance.monthlyBills.payment.cvvHelp.amexDescription') }}
          </span>
          <img
            :src="CvvTipFront"
            :alt="$t('balance.monthlyBills.payment.cvvHelp.amexImageAlt')"
            class="w-full"
          />
          <span>
            {{ $t('balance.monthlyBills.payment.cvvHelp.amexTitle') }}
          </span>
        </div>
      </div>
    </Modal>

    <!-- 3DS 验证弹窗（渠道要求时打开加载银行验证页） -->
    <ThreeDsModal ref="threeDsModalRef" @cancel="handleThreeDsCancel" />
  </BasicModal>
</template>
