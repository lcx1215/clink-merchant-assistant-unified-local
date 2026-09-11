import type { BillingAddressJson } from '#/api/system/balance/billing/model';

import {
  GBStateOptions,
  needSelectRegionCountry,
  NZStateOptions,
} from '#/utils/region';

export interface GooglePostalAddress {
  addressLines?: string[];
  administrativeArea?: string;
  locality?: string;
  postalCode?: string;
}

export interface GoogleAddressComponent {
  longText?: null | string;
  shortText?: null | string;
  types: string[];
}

export interface GooglePlaceAddressData {
  addressComponents?: GoogleAddressComponent[];
  displayName?: string;
  formattedAddress?: string;
  postalAddress?: GooglePostalAddress | null;
}

export const NEED_ADDRESS_COUNTRIES = new Set(['AU', 'CA', 'GB', 'NZ', 'US']);

export type BillingAddressField =
  | 'city'
  | 'country'
  | 'line1'
  | 'postalCode'
  | 'region';
export type BillingAddressFieldError = 'maxLength' | 'required';

export function sanitizePostalCode(value: string | undefined) {
  return (value ?? '').replaceAll(/\s/g, '').slice(0, 10);
}

export function createBillingAddress(
  source?: BillingAddressJson | null,
): BillingAddressJson {
  const address = source ?? {};
  return {
    country: address.country ?? '',
    region: address.region || address.state || '',
    city: address.city ?? '',
    line1: address.line1 ?? '',
    line2: address.line2 ?? '',
    postalCode: address.postalCode ?? '',
  };
}

export function createGoogleAutocompleteRequest(
  input: string,
  country: string | undefined,
  sessionToken: google.maps.places.AutocompleteSessionToken | undefined,
): google.maps.places.AutocompleteRequest {
  return {
    input,
    includedRegionCodes: country ? [country] : undefined,
    language: 'en-US',
    sessionToken,
  };
}

export function googleDataToBillingAddress(
  data: GooglePlaceAddressData,
  country?: string,
): BillingAddressJson {
  const { addressComponents, displayName, postalAddress } = data;
  const address: BillingAddressJson = {
    line1: undefined,
    line2: undefined,
    city: undefined,
    postalCode: undefined,
    region: undefined,
  };

  if (postalAddress) {
    address.line1 = postalAddress.addressLines?.[0] ?? displayName;
    if ((postalAddress.addressLines?.length ?? 0) > 1) {
      address.line1 = postalAddress.addressLines?.join(', ');
    }
    address.city = postalAddress.locality;
    address.postalCode = postalAddress.postalCode;
  }

  address.line1 ||= displayName;

  if (!address.city) {
    address.city =
      addressComponents?.find(
        (item) =>
          item.types.includes('locality') && item.types.includes('political'),
      )?.longText ?? undefined;
  }
  if (!address.city) {
    address.city =
      addressComponents?.find((item) =>
        item.types.includes('administrative_area_level_3'),
      )?.longText ?? undefined;
  }
  if (!address.city) {
    address.city =
      addressComponents?.find((item) => item.types.includes('postal_town'))
        ?.longText ?? undefined;
  }

  if (!address.postalCode) {
    address.postalCode =
      addressComponents?.find((item) => item.types.includes('postal_code'))
        ?.longText ?? undefined;
  }

  const regionComponent = addressComponents?.find((item) =>
    item.types.includes('administrative_area_level_1'),
  );
  address.region = needSelectRegionCountry.includes(country ?? '')
    ? (regionComponent?.shortText ?? undefined)
    : (postalAddress?.administrativeArea ??
      regionComponent?.longText ??
      undefined);

  let region = address.region;
  if (country === 'NZ') {
    const normalizedRegion = region?.replace(/ Region$/i, '').trim();
    const regionLabel =
      normalizedRegion === 'Wellington'
        ? 'Greater Wellington'
        : normalizedRegion;
    region = regionLabel
      ? NZStateOptions.find(
          (item) => item.label === regionLabel || item.value === regionLabel,
        )?.value
      : undefined;
  }
  if (country === 'GB') {
    const normalizedRegion = region?.trim();
    region = normalizedRegion
      ? GBStateOptions.find(
          (item) =>
            item.label === normalizedRegion || item.value === normalizedRegion,
        )?.value
      : undefined;
  }
  address.region = region;

  return address;
}

export function applyBillingAddressSuggestion(
  current: BillingAddressJson,
  suggestion: BillingAddressJson,
  sanitizePostal = false,
) {
  return createBillingAddress({
    ...suggestion,
    country: current.country,
    postalCode: sanitizePostal
      ? sanitizePostalCode(suggestion.postalCode)
      : suggestion.postalCode,
  });
}

export function requiresDetailedAddress(address?: BillingAddressJson | null) {
  return NEED_ADDRESS_COUNTRIES.has(address?.country ?? '');
}

export function getBillingAddressFieldErrors(
  address?: BillingAddressJson | null,
): Partial<Record<BillingAddressField, BillingAddressFieldError>> {
  const normalized = createBillingAddress(address);
  const errors: Partial<Record<BillingAddressField, BillingAddressFieldError>> =
    {};
  if (!normalized.country?.trim()) {
    errors.country = 'required';
    return errors;
  }
  if (!requiresDetailedAddress(normalized)) {
    return errors;
  }
  for (const field of ['line1', 'city', 'region'] as const) {
    if (!normalized[field]?.trim()) {
      errors[field] = 'required';
    }
  }
  const postalCode = normalized.postalCode?.trim() ?? '';
  if (!postalCode) {
    errors.postalCode = 'required';
  } else if (postalCode.length > 10) {
    errors.postalCode = 'maxLength';
  }
  return errors;
}

export function isBillingAddressComplete(address?: BillingAddressJson | null) {
  return Object.keys(getBillingAddressFieldErrors(address)).length === 0;
}

export function normalizeBillingAddress(
  address?: BillingAddressJson | null,
): BillingAddressJson {
  const normalized = createBillingAddress(address);
  const country = normalized.country?.trim() ?? '';
  if (!requiresDetailedAddress({ country })) {
    return { country };
  }
  return {
    country,
    region: normalized.region?.trim() ?? '',
    city: normalized.city?.trim() ?? '',
    line1: normalized.line1?.trim() ?? '',
    line2: normalized.line2?.trim() ?? '',
    postalCode: normalized.postalCode?.trim() ?? '',
  };
}

export function formatBillingAddress(address?: BillingAddressJson | null) {
  const normalized = createBillingAddress(address);
  const country = normalized.country?.trim() ?? '';
  const region = normalized.region?.trim() ?? '';
  if (!country) {
    return '-';
  }
  if (!region) {
    return country;
  }
  const countryAndPostal = [country, normalized.postalCode?.trim()]
    .filter(Boolean)
    .join(' ');
  const parts = [
    normalized.line2?.trim(),
    normalized.line1?.trim(),
    normalized.city?.trim(),
    region,
    countryAndPostal,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : '-';
}
