<script setup lang="ts">
import type { MenuInfo } from 'ant-design-vue/es/menu/src/interface';

import type { VxeGridProps } from '#/adapter/vxe-table';
import type { User } from '#/api/system/user/model';

import { ref } from 'vue';

import { useAccess } from '@vben/access';
import { useVbenDrawer } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { preferences } from '@vben/preferences';
import { cloneDeep } from '@vben/utils';

import { MoreOutlined } from '@ant-design/icons-vue';
import {
  Avatar,
  Dropdown,
  InputSearch,
  Menu,
  MenuItem,
  Modal,
  Select,
  Space,
} from 'ant-design-vue';
import { pickBy } from 'lodash-es';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { sendResetPwdEmailByUserId } from '#/api';
import { resetUserOtp } from '#/api/system/profile';
import { userStatusChange } from '#/api/system/user';
import { platformUserList } from '#/api/user';
import { ClearFilter, SearchPopover, TableSwitch } from '#/components/table';
import { getDictOptions } from '#/utils/dict';

import { columns } from './data';
import userDrawer from './user-drawer.vue';
import userInfoDrawer from './user-info-drawer.vue';

interface Props {
  listApi?: typeof platformUserList;
  /**
   * 是否为租户用户页面 租户用户允许新增
   */
  isTenantUser?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  listApi: () => platformUserList,
  isTenantUser: true,
});

interface FormVales {
  userId: string;
  roleIds: string | undefined;
  status: string | undefined;
}

/**
 * 这里用于表单绑定
 */
const defaultValues: FormVales = {
  userId: '',
  roleIds: undefined,
  status: undefined,
};
const formValues = ref<FormVales>(cloneDeep(defaultValues));

const submitFormValues = ref<Record<string, any>>({});

const roleOptions = getDictOptions(DictEnum.role_id);

const gridOptions: VxeGridProps = {
  checkboxConfig: {
    // 高亮
    highlight: true,
    // 翻页时保留选中状态
    reserve: true,
    // 点击行选中
    trigger: 'default',
  },
  columns: columns(roleOptions),
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        return await props.listApi({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...submitFormValues.value,
        });
      },
    },
  },
  rowConfig: {
    keyField: 'userId',
    height: 48,
  },
  id: 'system-user-index',
  rowClassName: 'hover:cursor-pointer',
};
const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
  gridEvents: {
    cellClick: ({ row }) => {
      handleInfo(row);
    },
  },
});

const [UserDrawer, userDrawerApi] = useVbenDrawer({
  connectedComponent: userDrawer,
});

function handleAdd() {
  userDrawerApi.setData({});
  userDrawerApi.open();
}

function handleEdit(row: User) {
  userDrawerApi.setData({ id: row.userId });
  userDrawerApi.open();
}

// function handleDownloadExcel() {
//   commonDownloadExcel(userExport, '用户管理', tableApi.formApi.form.values);
// }

async function handleFormSubmit() {
  submitFormValues.value = cloneDeep(formValues.value);
  // 过滤空参数 空参数会导致查询结果异常
  const filterParams = pickBy(submitFormValues.value, (value) => !!value);
  submitFormValues.value = filterParams as any;
  await tableApi.reload();
}

async function handleReset() {
  formValues.value = cloneDeep(defaultValues);
  submitFormValues.value = {};
  await tableApi.reload();
}

function handleFieldHide(field: keyof FormVales) {
  // 提交数据和当前数据不一致 设置为相同的数据
  // 适用于输入了但没有点击提交的情况 直接关闭弹窗
  if (submitFormValues.value[field] !== formValues.value[field]) {
    formValues.value[field] = submitFormValues.value[field];
  }
}
function roleOptionsFormatter(v: string) {
  return roleOptions.find((item) => item.value === v)?.label ?? '';
}

const statusOptions = getDictOptions(DictEnum.SYS_NORMAL_DISABLE);
function statusOptionsFormatter(v: string) {
  return statusOptions.find((item) => item.dictValue === v)?.label ?? '';
}

async function userStatusUpdate(row: any) {
  await userStatusChange({ userId: row.userId, status: row.status });
}

const [UserInfoDrawer, userInfoDrawerApi] = useVbenDrawer({
  connectedComponent: userInfoDrawer,
});

function handleInfo(record: any) {
  userInfoDrawerApi.setData({ userId: record.userId }).open();
}
function handResetPwd(record: any) {
  Modal.confirm({
    title: $t('pages.common.tip'),
    content: $t('platform.user.resetUserPwd', [record.email]),
    onOk: async () => {
      await sendResetPwdEmailByUserId(record.userId);
    },
  });
  // userResetPwdModalApi.setData({ record }).open();
}

function handleResetMFA(record: any) {
  Modal.confirm({
    title: $t('pages.common.tip'),
    content: $t('platform.user.resetMFAConfirm'),
    onOk: async () => {
      await resetUserOtp(record.userId);
    },
  });
}

function handleDropdownClick(menuInfo: MenuInfo, record: any) {
  switch (menuInfo.key) {
    case 'edit': {
      // aa
      handleEdit(record);
      break;
    }
    case 'reset': {
      handResetPwd(record);
      break;
    }
    case 'resetMFA': {
      handleResetMFA(record);
      break;
    }
  }
}

const { hasAccessByCodes } = useAccess();
</script>

<template>
  <div class="flex h-full flex-col">
    <BasicTable>
      <template #toolbar-actions>
        <div class="flex flex-wrap items-center gap-2">
          <InputSearch
            v-model:value="formValues.userId"
            class="w-[250px]"
            allow-clear
            :placeholder="$t('platform.user.userId')"
            @search="handleFormSubmit"
          />
          <SearchPopover
            :field-name="$t('platform.user.role')"
            v-model:value="formValues.roleIds"
            :show-condition="() => !!formValues.roleIds"
            :formatter="roleOptionsFormatter"
            @hide="() => handleFieldHide('roleIds')"
            @submit="handleFormSubmit"
          >
            <Select
              :options="roleOptions"
              v-model:value="formValues.roleIds"
              :placeholder="$t('ui.formRules.selectRequired')"
              allow-clear
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('settings.merchant.status')"
            v-model:value="formValues.status"
            :show-condition="() => !!formValues.status"
            :formatter="statusOptionsFormatter"
            @hide="() => handleFieldHide('status')"
            @submit="handleFormSubmit"
          >
            <Select
              v-model:value="formValues.status"
              :options="getDictOptions(DictEnum.SYS_NORMAL_DISABLE)"
              allow-clear
              :placeholder="$t('ui.formRules.selectRequired')"
            />
          </SearchPopover>
          <ClearFilter @click="handleReset" />
        </div>
      </template>
      <template #toolbar-tools>
        <Space>
          <!-- <a-button
            v-access:code="['system:user:export']"
            @click="handleDownloadExcel"
          >
            {{ $t('pages.common.export') }}
          </a-button> -->
          <a-button
            type="primary"
            v-access:code="['system:user:add']"
            v-if="isTenantUser"
            @click="handleAdd"
          >
            {{ $t('pages.common.add') }}
          </a-button>
        </Space>
      </template>
      <template #avatar="{ row }">
        <!-- 可能要判断空字符串情况 所以没有使用?? -->
        <Avatar :src="row.avatar || preferences.app.defaultAvatar" />
      </template>
      <template #status="{ row }">
        <TableSwitch
          v-model:value="row.status"
          :api="() => userStatusUpdate(row)"
          :disabled="row.userId === 1"
          @reload="() => tableApi.query()"
        />
      </template>
      <template #action="{ row }">
        <template v-if="row.userId !== 1">
          <Dropdown placement="bottomRight" @click="(e) => e.stopPropagation()">
            <template #overlay>
              <Menu @click="(e) => handleDropdownClick(e, row)">
                <MenuItem
                  v-if="hasAccessByCodes(['system:user:edit'])"
                  key="edit"
                >
                  <span v-access:code="['system:user:edit']">
                    {{ $t('pages.common.edit') }}
                  </span>
                </MenuItem>
                <MenuItem
                  v-if="hasAccessByCodes(['system:user:resetPwd'])"
                  key="reset"
                >
                  <span v-access:code="['system:user:resetPwd']">
                    {{ $t('platform.user.resetPwd') }}
                  </span>
                </MenuItem>
                <MenuItem key="resetMFA">
                  {{ $t('platform.user.resetMFA') }}
                </MenuItem>
              </Menu>
            </template>
            <template #default>
              <MoreOutlined class="mr-3 rotate-90 text-[20px]" />
            </template>
          </Dropdown>
        </template>
      </template>
    </BasicTable>
    <UserDrawer @reload="tableApi.query()" />
    <UserInfoDrawer />
  </div>
</template>
