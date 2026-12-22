/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Backend base URL, default `/api`. */
  readonly VITE_API_URL?: string
  /** `1` = static demo build (GitHub Pages): no backend, data from BASE_URL/data, demo login checked in the browser. */
  readonly VITE_STATIC_DEMO?: string
}
