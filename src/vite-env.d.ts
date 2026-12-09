/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Full API base URL, e.g. https://vouch-staging.example.edu/api. Defaults to /api. */
  readonly VITE_API_URL?: string;
}
