export {};

export interface ConnectStripAccountRequest {
  stripeSecretKey: string;
  stripeAccountId?: string;
  taskId?: string;
  webhookSecret?: string;
}

export interface MigrationTaskDetailResponseList {
  taskId: string;
  stripeAccountId: string;
  entityMigrationStatus: string;
  migrationType: string;
  progress: number;
  updateTime: string;
  migrationTaskStatus: string;
}

export interface MigrationDashBoardData {
  totalNum: number;
  connectedNum: number;
  synchronizingNum: number;
  pausedNum: number;
  mirroringNum: number;
  migratingNum: number;
  fullyMigratedNum: number;
  migrationTaskDetailResponseList: MigrationTaskDetailResponseList[];
}

export interface PreviewData {
  accountId: string;
  migrationType: string;
  customersNum: number;
  productsNum: number;
  subscriptionsNum: number;
  paymentMethodsNum: number;
  invoicesNum: number;
  pricesNum: number;
  couponsNum: number;
  promotionCodesNum: number;
  migrationTotalTime: number;
  dataEstimatedTime: number;
  validationEstimatedTime: number;
  collectionFinished: boolean;
}

export interface RootObject {
  code: number;
  msg: string;
  data: Data;
}

export interface ConnectStripAccountResponse {
  accountId: string;
  accountName: string;
  taskId: string;
}

export interface Common {
  successNum: number;
  failNum: number;
  status: string;
  objectType: string;
}

export interface MigrationStatisticsInProgressResponse {
  taskId: string;
  accountId: string;
  accountName: string;
  startDate: string;
  estCompletion: number;
  status: string;
  customers: Common;
  products: Product;
  subscriptions: Common;
  paymentMethods: Common;
  invoices: Common;
  prices: Common;
  coupons: Common;
  promotionCodes: Common;
  taskProgress: number;
  taskSuccessRate: number;
  migrationDataFailSum: number;
}

export interface MigrationStatisticsCompleteResponse {
  taskId: string;
  accountId: string;
  accountName: string;
  startDate: string;
  estCompletion?: any;
  status: string;
  customers: Customer;
  products: Product;
  subscriptions: Subscription;
  paymentMethods: PaymentMethod;
  invoices: Invoice;
  prices: Price;
  taskProgress: number;
  taskSuccessRate: number;
  migrationDataFailSum?: any;
  completionDate: string;
  duration: string;
  runningTime: number;
  entityMigrationStatus: string;
  recordsSynchronizedCount: number;
  coupons: Common;
  promotionCodes: Common;
}

export interface ErrorObject {
  id: string;
  objectId: string;
  objectName: string;
  errorMessage: string;
  time: string;
}

export interface StripeProduct {
  id: string;
  object: string;
  active: boolean;
  created: number;
  defaultPrice: string;
  description?: any;
  images: string[];
  livemode: boolean;
  marketingFeatures: any[];
  metadata: {
    [key: string]: string;
  };
  name: string;
  packageDimensions?: any;
  shippable?: any;
  statementDescriptor?: any;
  taxCode: string;
  unitLabel?: any;
  updated: number;
  url?: any;
}
