import type { Ref } from 'vue';
import type { RouteLocationNormalizedLoaded } from 'vue-router';

import { watch } from 'vue';

interface UseRouteQueryTypeOptions<
  FormValues extends { statusSet: number[] | undefined },
> {
  currentTab: Ref<string | undefined>;
  formValues: Ref<FormValues>;
  route: RouteLocationNormalizedLoaded;
  routePath?: string;
  submitFormValues: Ref<Record<string, any>>;
}

export function useRouteQueryType<
  FormValues extends { statusSet: number[] | undefined },
>(options: UseRouteQueryTypeOptions<FormValues>) {
  const {
    currentTab,
    formValues,
    route,
    routePath = '/transactions',
    submitFormValues,
  } = options;
  let syncedRouteType: string | undefined;

  function getRouteTypeQuery() {
    const { type } = route.query;
    const value = Array.isArray(type) ? type[0] : type;
    if (typeof value !== 'string' || !value) {
      return undefined;
    }
    return value;
  }

  function syncRouteQueryType() {
    const routeType = getRouteTypeQuery();
    syncedRouteType = routeType;
    if (!routeType) {
      currentTab.value = undefined;
      formValues.value.statusSet = undefined;
      Reflect.deleteProperty(submitFormValues.value, 'statusSet');
      return;
    }

    const statusSet = routeType
      .split(',')
      .map(Number)
      .filter((item) => Number.isFinite(item));
    currentTab.value = routeType;
    formValues.value.statusSet = statusSet;
    submitFormValues.value.statusSet = statusSet;
  }

  function watchRouteQueryType(reload: () => Promise<void> | void) {
    return watch(
      () => route.fullPath,
      async () => {
        if (route.path !== routePath) {
          return;
        }
        const routeType = getRouteTypeQuery();
        if (routeType === syncedRouteType) {
          return;
        }
        syncRouteQueryType();
        await reload();
      },
    );
  }

  return {
    syncRouteQueryType,
    watchRouteQueryType,
  };
}
