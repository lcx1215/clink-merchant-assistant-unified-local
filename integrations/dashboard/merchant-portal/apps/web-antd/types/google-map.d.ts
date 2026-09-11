import '@types/google.maps';

declare global {
  interface ImportMetaEnv {
    readonly VITE_GOOGLE_MAP_KEY: string;
  }

  namespace google.maps.places {
    interface Place {
      postalAddress?: null | {
        addressLines: string[];
        administrativeArea: string;
        languageCode: string;
        locality: string;
        organization: null | string;
        postalCode: string;
        recipients: string[];
        regionCode: string;
        sortingCode: null | string;
        sublocality: null | string;
      };
    }
  }
}
