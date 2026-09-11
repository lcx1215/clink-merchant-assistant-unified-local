import { defineComponent, h } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import airwallexApiKeyModal from './airwallex/airwallex-api-key-modal.vue';
import airwallexClientIdModal from './airwallex/airwallex-client-id-modal.vue';
import aydenApiKeyModal from './ayden/adyen-api-key-modal.vue';
import adyenMerchantAccount from './ayden/adyen-merchant-account.vue';
import adyenUrlPrefixModal from './ayden/adyen-url-prefix-modal.vue';
import checkoutApiKeyModal from './checkout/checkout-api-key-modal.vue';
import checkoutChannelIdModal from './checkout/checkout-channel-id-modal.vue';
import checkoutClientIdModal from './checkout/checkout-client-id-modal.vue';

export function useChannelGuideModal() {
  // adyen api key modal
  const [AydenApiKeyModal, aydenApiKeyModalApi] = useVbenModal({
    connectedComponent: aydenApiKeyModal,
  });

  // adyen merchant account modal
  const [AdyenMerchantAccountModal, adyenMerchantAccountModalApi] =
    useVbenModal({
      connectedComponent: adyenMerchantAccount,
    });

  // adyen url prefix modal
  const [AdyenUrlPrefixModal, adyenUrlPrefixModalApi] = useVbenModal({
    connectedComponent: adyenUrlPrefixModal,
  });

  // airwallex api key modal
  const [AirwallexApiKeyModal, airwallexApiKeyModalApi] = useVbenModal({
    connectedComponent: airwallexApiKeyModal,
  });

  // airwallex client id modal
  const [AirwallexClientIdModal, airwallexClientIdModalApi] = useVbenModal({
    connectedComponent: airwallexClientIdModal,
  });

  // checkout api key modal
  const [CheckoutApiKeyModal, checkoutApiKeyModalApi] = useVbenModal({
    connectedComponent: checkoutApiKeyModal,
  });

  const [CheckoutChannelIdModal, checkoutChannelIdModalApi] = useVbenModal({
    connectedComponent: checkoutChannelIdModal,
  });

  // checkout client id modal
  const [CheckoutClientIdModal, checkoutClientIdModalApi] = useVbenModal({
    connectedComponent: checkoutClientIdModal,
  });

  const ModalCollection = defineComponent({
    components: {
      AydenApiKeyModal,
      AdyenMerchantAccountModal,
      AdyenUrlPrefixModal,
      AirwallexApiKeyModal,
      AirwallexClientIdModal,
      CheckoutApiKeyModal,
      CheckoutChannelIdModal,
      CheckoutClientIdModal,
    },
    render() {
      return h('div', {}, [
        h(AydenApiKeyModal),
        h(AdyenMerchantAccountModal),
        h(AdyenUrlPrefixModal),
        h(AirwallexApiKeyModal),
        h(AirwallexClientIdModal),
        h(CheckoutApiKeyModal),
        h(CheckoutChannelIdModal),
        h(CheckoutClientIdModal),
      ]);
    },
  });

  const apis = {
    aydenApiKeyModalApi,
    adyenMerchantAccountModalApi,
    adyenUrlPrefixModalApi,
    airwallexApiKeyModalApi,
    airwallexClientIdModalApi,
    checkoutApiKeyModalApi,
    checkoutChannelIdModalApi,
    checkoutClientIdModalApi,
  };

  return [ModalCollection, apis] as const;
}
