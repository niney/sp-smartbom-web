/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SAMPLEPCB_URL: string
  readonly VITE_SEARCH_SERVER_URL: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
