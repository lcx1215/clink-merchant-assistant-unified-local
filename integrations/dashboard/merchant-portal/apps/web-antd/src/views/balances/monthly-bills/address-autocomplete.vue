<script setup lang="ts">
import type { BillingAddressJson } from '#/api/system/balance/billing/model';

import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';

import { Loader } from '@googlemaps/js-api-loader';
import { AutoComplete, Input } from 'ant-design-vue';
import { debounce } from 'lodash-es';

import {
  createGoogleAutocompleteRequest,
  googleDataToBillingAddress,
} from './billing-address';

interface AddressCompleteOption {
  label: string;
  placePrediction: google.maps.places.PlacePrediction | null;
  value: string;
}

defineOptions({ name: 'AddressAutocomplete' });

const props = withDefaults(
  defineProps<{
    country?: string;
    disabled?: boolean;
    modelValue?: string;
    placeholder?: string;
    status?: 'error' | 'warning';
  }>(),
  {
    country: undefined,
    disabled: false,
    modelValue: '',
    placeholder: undefined,
    status: undefined,
  },
);

const emit = defineEmits<{
  select: [value: BillingAddressJson];
  'update:modelValue': [value: string];
}>();

const options = shallowRef<AddressCompleteOption[]>([]);
const placesReady = ref(false);
const sessionToken = shallowRef<google.maps.places.AutocompleteSessionToken>();

let placesLibraryPromise: Promise<google.maps.PlacesLibrary> | undefined;
let componentActive = true;
let searchSequence = 0;
let selectionSequence = 0;
let pendingSearch:
  | undefined
  | {
      country: string | undefined;
      inputValue: string;
      sequence: number;
    };

function loadPlacesLibrary() {
  placesLibraryPromise ??= new Loader({
    apiKey: import.meta.env.VITE_GOOGLE_MAP_KEY,
  }).importLibrary('places');
  return placesLibraryPromise;
}

function generateSessionToken() {
  sessionToken.value = new google.maps.places.AutocompleteSessionToken();
}

onMounted(async () => {
  try {
    await loadPlacesLibrary();
    if (!componentActive) {
      return;
    }
    generateSessionToken();
    placesReady.value = true;
    const search = pendingSearch;
    if (
      search &&
      search.sequence === searchSequence &&
      search.country === props.country
    ) {
      pendingSearch = undefined;
      fetchSuggestions(search.inputValue, search.country, search.sequence);
    }
  } catch {
    placesLibraryPromise = undefined;
    placesReady.value = false;
    pendingSearch = undefined;
    options.value = [];
  }
});

const fetchSuggestions = debounce(
  async (inputValue: string, country: string | undefined, sequence: number) => {
    if (!placesReady.value || inputValue.endsWith(' ')) {
      return;
    }
    try {
      const { suggestions } =
        await google.maps.places.AutocompleteSuggestion.fetchAutocompleteSuggestions(
          createGoogleAutocompleteRequest(
            inputValue,
            country,
            sessionToken.value,
          ),
        );
      if (sequence !== searchSequence || country !== props.country) {
        return;
      }
      options.value = suggestions.map((suggestion) => {
        const placePrediction = suggestion.placePrediction;
        return {
          label: placePrediction?.text?.text.toString() ?? '',
          value: placePrediction?.placeId ?? '',
          placePrediction,
        };
      });
    } catch {
      if (sequence === searchSequence && country === props.country) {
        options.value = [];
      }
    }
  },
  300,
);

function handleSearch(inputValue: string) {
  selectionSequence += 1;
  const sequence = ++searchSequence;
  if (!inputValue) {
    fetchSuggestions.cancel();
    pendingSearch = undefined;
    options.value = [];
    return;
  }
  if (!placesReady.value) {
    fetchSuggestions.cancel();
    pendingSearch = {
      country: props.country,
      inputValue,
      sequence,
    };
    return;
  }
  pendingSearch = undefined;
  fetchSuggestions(inputValue, props.country, sequence);
}

onBeforeUnmount(() => {
  componentActive = false;
  searchSequence += 1;
  selectionSequence += 1;
  pendingSearch = undefined;
  fetchSuggestions.cancel();
});

watch(
  () => props.country,
  () => {
    searchSequence += 1;
    selectionSequence += 1;
    pendingSearch = undefined;
    fetchSuggestions.cancel();
    options.value = [];
    if (placesReady.value) {
      generateSessionToken();
    }
  },
);

function handleValueUpdate(value: unknown) {
  emit('update:modelValue', typeof value === 'string' ? value : '');
}

async function handleSelect(_value: unknown, rawOption: unknown) {
  const option = rawOption as AddressCompleteOption;
  if (!option.placePrediction) {
    return;
  }

  const country = props.country;
  const previousValue = props.modelValue;
  const sequence = ++selectionSequence;
  searchSequence += 1;
  pendingSearch = undefined;
  fetchSuggestions.cancel();
  options.value = [];
  emit('update:modelValue', ' ');

  try {
    const placeInfo = option.placePrediction.toPlace();
    await placeInfo.fetchFields({
      fields: [
        'displayName',
        'formattedAddress',
        'postalAddress',
        'addressComponents',
      ],
    });
    if (sequence !== selectionSequence || country !== props.country) {
      return;
    }
    emit(
      'select',
      googleDataToBillingAddress(
        {
          displayName: placeInfo.displayName?.toString(),
          formattedAddress: placeInfo.formattedAddress?.toString(),
          postalAddress: placeInfo.postalAddress,
          addressComponents: placeInfo.addressComponents,
        },
        country,
      ),
    );
    generateSessionToken();
    options.value = [];
  } catch {
    if (sequence === selectionSequence && country === props.country) {
      emit('update:modelValue', option.label || previousValue || '');
      options.value = [];
    }
  }
}
</script>

<template>
  <AutoComplete
    :value="modelValue"
    :disabled="disabled"
    :options="options"
    :filter-option="false"
    :get-popup-container="(node) => node.parentNode"
    @update:value="handleValueUpdate"
    @search="handleSearch"
    @select="handleSelect"
  >
    <Input
      :disabled="disabled"
      :placeholder="placeholder"
      :status="status"
      allow-clear
    />
    <template #option="{ label }">
      <div class="flex items-center gap-2 whitespace-pre-line break-all">
        <span>{{ label }}</span>
      </div>
    </template>
  </AutoComplete>
</template>
