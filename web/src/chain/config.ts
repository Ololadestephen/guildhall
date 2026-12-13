const env = import.meta.env;

export const CHAIN_ID: string = env.VITE_CHAIN_ID ?? "onyx-1";
export const CHAIN_NAME: string = env.VITE_CHAIN_NAME ?? "Onyx testnet";
export const RPC_URL: string =
  // Temporary: Onyx's official RPC is down; Onbloc's community node serves onyx-1.
  env.VITE_RPC_URL ?? "https://onyx.rpc.onbloc.xyz";
export const INDEXER_URL: string =
  env.VITE_INDEXER_URL ??
  "https://indexer.onyx.testnets.gno.land/graphql/query";
export const REALM_PATH: string =
  env.VITE_REALM_PATH ?? "gno.land/r/nym-ololade001/guildhall/v2";
export const PACKAGE_PATH: string =
  env.VITE_PACKAGE_PATH ?? "gno.land/p/nym-ololade001/guild/v1";
export const LEGACY_REALM_PATH: string =
  env.VITE_LEGACY_REALM_PATH ?? "gno.land/r/nym-ololade001/guildhall/v1";
export const LEGACY_PACKAGE_PATH: string =
  env.VITE_LEGACY_PACKAGE_PATH ?? "gno.land/p/nym-ololade001/guild/v0";
export const GNOWEB_URL: string =
  env.VITE_GNOWEB_URL ?? "https://onyx.testnets.gno.land";
export const AGENT_ADDRESS: string =
  env.VITE_AGENT_ADDRESS ?? "g1tea8n2u3myrhf9g4jjr2hvlzp48feevt6l6h7s";
export const AGENTS_REALM_PATH: string =
  env.VITE_AGENTS_REALM_PATH ?? "gno.land/r/nym-ololade001/agents/v0";
export const GITHUB_URL: string = env.VITE_GITHUB_URL ?? "https://github.com/Ololadestephen/guildhall";

export const realmURL = `${GNOWEB_URL}/${REALM_PATH.replace(/^gno\.land\//, "")}`;
export const legacyRealmURL = `${GNOWEB_URL}/${LEGACY_REALM_PATH.replace(/^gno\.land\//, "")}`;
