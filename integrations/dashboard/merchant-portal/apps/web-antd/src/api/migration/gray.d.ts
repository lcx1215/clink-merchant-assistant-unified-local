export interface Customer {
  grayscaleCount: number;
  nonGrayscaleCount: number;
  totalCount: number;
}

export interface Subscription {
  grayscaleCount: number;
  nonGrayscaleCount: number;
  totalCount: number;
}

export interface Metric {
  total: number;
  successful: number;
  failed: number;
  successRate: number;
}

export interface GrayScaleData {
  grayscaleEnabled: boolean;
  grayscalePercentage: number;
  customers: Customer;
  subscriptions: Subscription;
  metrics: Metric;
  updatedAt?: any;
}
