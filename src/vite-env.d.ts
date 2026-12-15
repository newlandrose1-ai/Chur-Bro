/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly NEXT_PUBLIC_ENABLE_LAB?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
