/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_HELIUS_RPC_MAINNET?: string;
  readonly VITE_HELIUS_RPC_DEVNET?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
