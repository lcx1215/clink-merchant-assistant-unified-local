import type { DictData } from '#/api/system/dict/dict-data-model';
import type { Role } from '#/api/system/user/model';

export function roleWithI18n(roleOptions: Role[], roleDictOptions: DictData[]) {
  return roleOptions.map((role) => {
    const dict = roleDictOptions.find((item) => item.dictValue === role.roleId);
    return {
      label: dict?.dictLabel ?? role.roleName,
      value: role.roleId,
    };
  });
}
