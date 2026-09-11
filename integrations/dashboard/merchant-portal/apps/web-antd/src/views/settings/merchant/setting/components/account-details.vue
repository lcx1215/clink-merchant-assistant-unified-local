<script setup lang="ts">
import type { RuleObject } from 'ant-design-vue/es/form';

import type { Entity } from '#/api/system/tenant/model';
import type { User } from '#/api/system/user/model';

import { computed, h, onMounted, onUnmounted, ref, shallowRef } from 'vue';

import { useAccess } from '@vben/access';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import {
  CopyOutlined,
  PauseOutlined,
  PlayCircleOutlined,
} from '@ant-design/icons-vue';
import {
  Card,
  Form,
  FormItem,
  Input,
  message,
  Modal,
  Select,
  Space,
  Spin,
  Textarea,
} from 'ant-design-vue';
import { pick } from 'lodash-es';

import {
  merchantInfo,
  merchantTimezone,
  merchantUpdate,
  setMerchantDisable,
  setMerchantEnable,
} from '#/api/portal/merchant';
import { tenantUserList } from '#/api/user';
import { DictTag } from '#/components/dict';
import { ImageUploadCropper } from '#/components/upload-cropper';
import { getDictOptions } from '#/utils/dict';
import { useCopy } from '#/utils/hooks';

import { merchantNamePattern } from '../../data';
import CompanyInfo from './company-info.vue';
import { merchantEmitter } from './emitter';

const props = defineProps<{ merchantId: string }>();

/**
 * 定义默认值 用于reset
 */
const defaultValues: any = {
  merchantId: undefined,
  merchantName: undefined,
  contactId: undefined,
  timezone: undefined,
  // countryCode: undefined,
  logo: '',
  remark: '',
  status: undefined,
};

/**
 * 表单数据ref
 */
const formData = ref(defaultValues);

type AntdFormRules<T> = Partial<Record<keyof T, RuleObject[]>> & {
  [key: string]: RuleObject[];
};
/**
 * 表单校验规则
 */
const formRules = ref<AntdFormRules<any>>({
  merchantId: [{ required: true, message: $t('ui.formRules.required') }],
  merchantName: [
    { required: true, message: $t('ui.formRules.required') },
    {
      required: true,
      pattern: merchantNamePattern,
      message: $t('settings.merchant.nameRule'),
    },
  ],
  contactId: [{ required: true, message: $t('ui.formRules.selectRequired') }],
  timezone: [{ required: true, message: $t('ui.formRules.selectRequired') }],
  countryCode: [{ required: true, message: $t('ui.formRules.selectRequired') }],
  logo: [{ required: true, message: $t('settings.merchant.logoRequired') }],
});

/**
 * useForm解构出表单方法
 */
const { validate, validateInfos } = Form.useForm(formData, formRules);

type Option = { label: string; value: string };
type UserOptions = Option & { email: string; phone: string };

const userOptions = shallowRef<UserOptions[]>([]);
const timezoneOptions = shallowRef<Option[]>([]);
const entity = ref<Entity>();

const loading = ref(false);
async function loadData() {
  loading.value = true;

  const [response, timezoneResp] = await Promise.all([
    merchantInfo(props.merchantId),
    merchantTimezone(),
  ]);
  // 赋值
  const data = pick(response, Object.keys(defaultValues));
  formData.value = data;
  entity.value = response.entity;

  // 需要根据权限
  if (hasAccessByCodes(['platform:user:list'])) {
    const userResp = await tenantUserList();
    // 用户list
    const options = userResp.rows.map((item: User) => ({
      label: item.nickName,
      value: item.userId,
      // 禁用
      disabled: item.status === '1',
      email: item.email,
      phone: item.phonenumber,
    }));
    userOptions.value = options;
  } else {
    // 无权限 使用contactInfo作为List
    const item = response.contactInfo;
    userOptions.value = [
      {
        label: item.nickName,
        value: item.userId,
        email: item.email,
        phone: item.phonenumber,
      },
    ];
  }

  // 时区
  timezoneOptions.value = timezoneResp.map((item) => ({
    label: item,
    value: item,
  }));

  loading.value = false;
}
onMounted(loadData);
onMounted(() => {
  merchantEmitter.on('reload', loadData);
});
onUnmounted(() => {
  merchantEmitter.off('reload', loadData);
});

// 当前选中的email
const currentUserEmail = computed(() => {
  const user = userOptions.value.find(
    (item) => item.value === formData.value.contactId,
  );
  return user?.email;
});
// 当前选中的phone
const currentUserPhone = computed(() => {
  const user = userOptions.value.find(
    (item) => item.value === formData.value.contactId,
  );
  return user?.phone;
});

const formDisabled = ref(false);
async function handleSubmit() {
  try {
    // logo单独校验 给出提示
    if (!formData.value.logo) {
      message.warning($t('settings.merchant.logoRequired'));
      return;
    }
    await validate();

    Modal.confirm({
      title: $t('pages.common.tip'),
      content: $t('settings.merchant.setting.accountDetails.saveConfirm'),
      centered: true,
      onOk: async () => {
        formDisabled.value = true;
        try {
          await merchantUpdate(formData.value);
        } catch (error) {
          console.error(error);
        } finally {
          formDisabled.value = false;
        }
      },
      onCancel: () => {
        formDisabled.value = false;
      },
    });
  } catch (error) {
    console.error(error);
  }
}

// const router = useRouter();
// function handleCancel() {
//   router.push('/settings/merchant');
// }

const { copyText } = useCopy();

const { hasAccessByCodes } = useAccess();
const hasEditAccess = computed(() =>
  hasAccessByCodes(['portal:merchant:edit']),
);

function handleEditStatus(status: 'disable' | 'enable') {
  const content =
    status === 'disable'
      ? $t('settings.merchant.disableContent')
      : $t('settings.merchant.enableContent');

  Modal.confirm({
    title: $t('pages.common.changeStatus'),
    content,
    centered: true,
    okButtonProps: { danger: true },
    onOk: async () => {
      if (status === 'disable') {
        await setMerchantDisable(props.merchantId);
      }
      if (status === 'enable') {
        await setMerchantEnable(props.merchantId);
      }
      await loadData();
    },
  });
}

const statusOptions = getDictOptions(DictEnum.sys_merchant_status);
</script>

<template>
  <div class="flex gap-[28px]">
    <Card size="small" :bordered="false" class="h-fit flex-1">
      <div>
        <Spin :spinning="loading">
          <Form :disabled="formDisabled || !hasEditAccess" layout="vertical">
            <div class="flex gap-[32px]">
              <FormItem label="Logo" v-bind="validateInfos.logo">
                <ImageUploadCropper
                  :disabled="!hasEditAccess"
                  class="relative"
                  cropper-mode="contain"
                  help-message-class="max-w-[500px]"
                  v-model:value="formData.logo"
                  :data="{ UploadType: 'merchant_logo' }"
                />
              </FormItem>
              <div class="flex flex-1 flex-col">
                <FormItem
                  class="flex-1"
                  :label="$t('settings.merchant.name')"
                  v-bind="validateInfos.merchantName"
                >
                  <Input
                    v-model:value="formData.merchantName"
                    :placeholder="$t('ui.formRules.required')"
                  />
                </FormItem>
                <FormItem
                  class="flex-1"
                  :label="$t('settings.merchant.id')"
                  v-bind="validateInfos.merchantId"
                >
                  <Input
                    v-model:value="formData.merchantId"
                    disabled
                    :placeholder="$t('ui.formRules.required')"
                  >
                    <template #addonAfter>
                      <CopyOutlined
                        class="cursor-pointer"
                        @click="copyText(formData.merchantId)"
                      />
                    </template>
                  </Input>
                </FormItem>
              </div>
            </div>
            <div class="grid grid-cols-2 gap-[24px]">
              <FormItem
                :label="$t('settings.merchant.contact')"
                v-bind="validateInfos.contactId"
              >
                <Select
                  v-model:value="formData.contactId"
                  :placeholder="$t('ui.formRules.selectRequired')"
                  :options="userOptions"
                  :show-search="true"
                  :disabled="!hasAccessByCodes(['platform:user:list'])"
                  option-filter-prop="label"
                />
              </FormItem>
              <FormItem :label="$t('profile.email')">
                <Input
                  disabled
                  v-model:value="currentUserEmail"
                  :placeholder="$t('ui.formRules.required')"
                />
              </FormItem>
            </div>
            <div class="grid grid-cols-2 gap-4">
              <!-- <FormItem
              :label="$t('customer.country')"
              v-bind="validateInfos.countryCode"
            >
              <Select
                v-model:value="formData.countryCode"
                :placeholder="$t('ui.formRules.selectRequired')"
                :options="countryOptionsWithFlag()"
                :field-names="{ label: 'labelWithFlag' }"
                :show-search="true"
                :disabled="!isPlatform"
                option-filter-prop="label"
              />
            </FormItem> -->
              <FormItem :label="$t('profile.phoneNumber')">
                <Input
                  disabled
                  v-model:value="currentUserPhone"
                  :placeholder="$t('ui.formRules.required')"
                />
              </FormItem>
              <FormItem
                :label="$t('settings.merchant.timezone')"
                v-bind="validateInfos.timezone"
              >
                <Select
                  v-model:value="formData.timezone"
                  :placeholder="$t('ui.formRules.selectRequired')"
                  :options="timezoneOptions"
                  :show-search="true"
                  option-filter-prop="label"
                />
              </FormItem>
            </div>

            <FormItem :label="$t('pages.common.remark')">
              <Textarea
                v-model:value="formData.remark"
                :placeholder="$t('ui.formRules.required')"
              />
            </FormItem>
            <FormItem>
              <div class="flex items-center justify-between gap-3">
                <div class="flex items-center gap-2">
                  <span
                    class="text-[14px] font-medium leading-[20px] text-[#1a1a1a99]"
                  >
                    {{ $t('settings.merchant.status') }}:
                  </span>
                  <DictTag
                    v-if="formData.status"
                    :dicts="statusOptions"
                    :value="formData.status"
                  />
                  <a-button
                    v-if="formData.status === '1'"
                    v-access:code="['portal:merchant:activate']"
                    @click="handleEditStatus('enable')"
                    :icon="h(PlayCircleOutlined)"
                  >
                    {{ $t('pages.common.actionActive') }}
                  </a-button>
                  <a-button
                    v-if="formData.status === '0'"
                    v-access:code="['portal:merchant:disable']"
                    @click="handleEditStatus('disable')"
                    :icon="h(PauseOutlined)"
                  >
                    {{ $t('pages.common.actionDisabled') }}
                  </a-button>
                </div>

                <Space v-access:code="['portal:merchant:edit']">
                  <!-- <a-button @click="handleCancel">
                  {{ $t('settings.merchant.setting.accountDetails.cancel') }}
                </a-button> -->
                  <a-button type="primary" @click="handleSubmit">
                    {{ $t('settings.merchant.setting.accountDetails.save') }}
                  </a-button>
                </Space>
              </div>
            </FormItem>
          </Form>
        </Spin>
      </div>
    </Card>

    <div :class="cn('flex flex-col gap-5', 'w-[500px]')">
      <Card size="small" :bordered="false" class="h-fit">
        <div
          :class="
            cn('rounded-[6px]', 'text-[#30343D]', 'flex flex-col', 'h-fit')
          "
        >
          <span class="text-[14px] font-medium leading-[20px]">
            {{ $t('settings.merchant.setting.accountDetails.quickTips') }}
          </span>
          <ul
            class="list-disc border-b pb-[20px] pl-[20px] text-sm text-[#8A8F9E]"
          >
            <li class="mt-[10px]">
              {{ $t('settings.merchant.setting.accountDetails.tip1') }}
            </li>
            <li class="mt-[10px]">
              {{ $t('settings.merchant.setting.accountDetails.tip2') }}
            </li>
            <li class="mt-[10px]">
              {{ $t('settings.merchant.setting.accountDetails.tip3') }}
            </li>
          </ul>
          <span class="mt-[20px] text-[14px] font-medium leading-[20px]">
            {{ $t('settings.merchant.setting.accountDetails.needHelp') }}
          </span>
          <div class="mt-[10px] flex items-center text-sm text-[#4B505D]">
            <span class="icon-[material-symbols--help-outline]"></span>
            <a
              class="ml-[6px]"
              href="https://docs.clinkbill.com"
              target="_blank"
            >
              {{ $t('settings.merchant.setting.accountDetails.help1') }}
            </a>
          </div>
          <div class="mt-[10px] flex items-center text-sm text-[#4B505D]">
            <span class="icon-[ic--outline-email]"></span>
            <a
              class="ml-[6px]"
              href="https://www.clinkbill.com/contact"
              target="_blank"
            >
              {{ $t('settings.merchant.setting.accountDetails.help2') }}
            </a>
          </div>
        </div>
      </Card>

      <Card size="small" :bordered="false" class="h-fit">
        <!-- 显示只读的公司信息 -->
        <CompanyInfo
          v-if="entity && entity.defaultFlag === 0"
          :entity="entity"
        />
      </Card>
    </div>
  </div>
</template>

<style lang="scss" scoped>
// 校验失败 上传组件添加border 更明显
:deep(.ant-form-item) {
  &:has(.ant-form-item-explain-error) {
    .ant-upload-wrapper {
      .ant-upload.ant-upload-select > span {
        border: 2px solid hsl(var(--destructive));
        border-radius: 4px;
      }
    }
  }

  // 上传logo校验提示信息的位置 改为logo的右侧
  &:has(.ant-upload-wrapper) {
    div.ant-form-item-explain-error {
      position: absolute;
      top: 20%;
      left: 125px;
      font-weight: bold;
    }
  }
}
</style>
