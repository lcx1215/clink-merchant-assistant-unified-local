import { useRouter } from 'vue-router';

export function useToSubscirption() {
  const router = useRouter();

  function toSubscription(subscriptionId: string) {
    router.push(`/subscriptions/details/${subscriptionId}`);
  }

  return {
    toSubscription,
  };
}
