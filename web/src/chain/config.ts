const env = import.meta.env;

export const CHAIN_ID: string = env.VITE_CHAIN_ID ?? "gnoland-1";
export const CHAIN_NAME: string = env.VITE_CHAIN_NAME ?? "Gno.land mainnet";
export const RPC_URL: string = env.VITE_RPC_URL ?? "https://rpc.gno.land:443";
export const INDEXER_URL: string =
  env.VITE_INDEXER_URL ?? "https://indexer.gno.land/graphql/query";
export const REALM_PATH: string =
  env.VITE_REALM_PATH ?? "gno.land/r/nym-ololade001/guildhall/v2";
export const PACKAGE_PATH: string =
  env.VITE_PACKAGE_PATH ?? "gno.land/p/nym-ololade001/guild/v1";
// Legacy v1 only exists where it was deployed (local gnodev, the old
// testnet). On mainnet there is no v1: empty path disables every
// legacy fetch and UI section.
export const LEGACY_REALM_PATH: string = env.VITE_LEGACY_REALM_PATH ?? "";
export const LEGACY_PACKAGE_PATH: string =
  env.VITE_LEGACY_PACKAGE_PATH ?? "";
export const GNOWEB_URL: string = env.VITE_GNOWEB_URL ?? "https://gno.land";
export const AGENT_ADDRESS: string =
  env.VITE_AGENT_ADDRESS ?? "g1tea8n2u3myrhf9g4jjr2hvlzp48feevt6l6h7s";
export const AGENTS_REALM_PATH: string =
  env.VITE_AGENTS_REALM_PATH ?? "gno.land/r/nym-ololade001/agents/v0";
export const GITHUB_URL: string = env.VITE_GITHUB_URL ?? "https://github.com/Ololadestephen/guildhall";

export const realmURL = `${GNOWEB_URL}/${REALM_PATH.replace(/^gno\.land\//, "")}`;
export const legacyRealmURL = `${GNOWEB_URL}/${LEGACY_REALM_PATH.replace(/^gno\.land\//, "")}`;

export const IS_MAINNET = CHAIN_ID === "gnoland-1";
