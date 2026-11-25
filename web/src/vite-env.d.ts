/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CHAIN_ID?: string;
  readonly VITE_CHAIN_NAME?: string;
  readonly VITE_RPC_URL?: string;
  readonly VITE_INDEXER_URL?: string;
  readonly VITE_REALM_PATH?: string;
  readonly VITE_PACKAGE_PATH?: string;
  readonly VITE_GNOWEB_URL?: string;
  readonly VITE_AGENT_ADDRESS?: string;
  readonly VITE_GITHUB_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
