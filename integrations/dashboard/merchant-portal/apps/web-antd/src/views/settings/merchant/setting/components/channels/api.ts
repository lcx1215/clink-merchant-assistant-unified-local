import { requestClient } from '#/api/request';

interface BaseParams {
  channelCode: string;
  paymentMethod: string;
}

export interface FormFieldResponse {
  channelCode: string;
  paymentMethod: string;
  allowedFields: string[];
}

export function formFieldRequiredForMerchant(params: BaseParams) {
  return requestClient.get<FormFieldResponse>(
    '/routing/properties/form-fields',
    { params },
  );
}

export function formFieldRequiredForPlatform(params: BaseParams) {
  return requestClient.get<FormFieldResponse>(
    '/routing/system/properties/form-fields',
    {
      params,
    },
  );
}
