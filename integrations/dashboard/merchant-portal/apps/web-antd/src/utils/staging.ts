/**
 * staging环境key 保存在本地
 */
export const STAGING_ENV_LOCAL_KEY = 'clink-staging-env-dashboard';

/**
 * key存放的位置
 * @returns localStorage | sessionStorage
 */
export const stageStorageGetter = () => localStorage;

/**
 * 配置staging环境
 * 将方法挂载到window上
 */
export function setupStaging() {
  window.enableStaging = () => {
    stageStorageGetter().setItem(STAGING_ENV_LOCAL_KEY, 'true');
    window.location.reload();
  };

  window.disableStaging = () => {
    stageStorageGetter().removeItem(STAGING_ENV_LOCAL_KEY);
    window.location.reload();
  };
}

/**
 * 获取当前环境是否是staging环境
 * @returns true | false
 */
export function storageEnableStaging() {
  return stageStorageGetter().getItem(STAGING_ENV_LOCAL_KEY) === 'true';
}
