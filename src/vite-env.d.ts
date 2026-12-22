/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_GOOGLE_CLIENT_ID_WEB?: string;
  readonly VITE_GOOGLE_CLIENT_ID_DESKTOP?: string;
  readonly VITE_GOOGLE_CLIENT_SECRET_DESKTOP?: string;
  readonly VITE_GOOGLE_CLIENT_ID_IOS?: string;
  readonly VITE_GOOGLE_CLIENT_ID_ANDROID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
