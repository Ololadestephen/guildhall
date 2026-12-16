// Narrow typed adapter over the injected window.adena API (Adena extension).
// Docs: notes/design/adena-docs.txt. Source check (adena-wallet
// packages/adena-extension/src/inject/types/transactions.ts): TransactionParams
// has NO fee field — Adena estimates gas itself via simulateTx
// (repositories/transaction/transaction-gas.ts), falling back to
// DEFAULT_GAS_WANTED = 2_000_000_000. So we do not pass gas; the approval
// sheet shows Adena's estimate.

import { normalizeTxHash } from "../chain/txStatus";

export interface AdenaResponse<T = unknown> {
  code: number;
  status: string; // "success" | "failure"
  type: string;
  message: string;
  data?: T;
}

export interface WalletAccount {
  address: string;
  coins: string; // e.g. "3618115104ugnot"
  chainId: string;
  accountNumber: string;
  sequence: string;
}

export interface ContractMessage {
  type: string;
  value: Record<string, unknown>;
}

export interface ContractTx {
  messages: ContractMessage[];
  memo?: string;
}

export interface BroadcastResult {
  hash: string; // base64, same form as the indexer and gnoscan
  height: string;
}

export interface NetworkInfo {
  chainId: string;
  rpcUrl: string;
  chainName: string;
}

/** The wallet surface the app needs. A test signer can implement this. */
export interface WalletProvider {
  establish(appName: string): Promise<void>;
  getAccount(): Promise<WalletAccount>;
  doContract(tx: ContractTx): Promise<BroadcastResult>;
  switchNetwork(chainId: string): Promise<void>;
  addNetwork(network: NetworkInfo): Promise<void>;
  onAccountChange(cb: (address: string) => void): void;
  onNetworkChange(cb: (chainId: string) => void): void;
}

export class WalletError extends Error {
  constructor(
    message: string,
    readonly code: number,
    readonly type: string,
  ) {
    super(message);
    this.name = "WalletError";
  }
}

interface AdenaGlobal {
  AddEstablish(name: string): Promise<AdenaResponse>;
  GetAccount(): Promise<
    AdenaResponse<{
      address?: string;
      coins?: string;
      chainId?: string;
      account_number?: string;
      accountNumber?: string;
      sequence?: string;
    }>
  >;
  DoContract(params: {
    messages: ContractMessage[];
    memo?: string;
  }): Promise<
    AdenaResponse<{ hash?: string; height?: string }>
  >;
  SwitchNetwork(chainId: string): Promise<AdenaResponse>;
  AddNetwork(network: NetworkInfo): Promise<AdenaResponse>;
  On(event: "changedAccount" | "changedNetwork", cb: (v: string) => void): void;
}

declare global {
  interface Window {
    adena?: AdenaGlobal;
  }
}

export function adenaAvailable(): boolean {
  return typeof window !== "undefined" && !!window.adena;
}

function fail<T>(res: AdenaResponse<T> | undefined, what: string): never {
  if (res && typeof res === "object") {
    throw new WalletError(res.message || `${what} failed`, res.code ?? 9000, res.type || "UNEXPECTED_ERROR");
  }
  throw new WalletError(`${what} returned no result`, 9000, "UNEXPECTED_ERROR");
}

async function call<T>(p: Promise<AdenaResponse<T>>, what: string): Promise<T> {
  let res: AdenaResponse<T>;
  try {
    res = await p;
  } catch (e) {
    if (e instanceof WalletError) throw e;
    throw new WalletError(e instanceof Error ? e.message : `${what} failed`, 9000, "UNEXPECTED_ERROR");
  }
  if (!res || res.status !== "success" || res.code !== 0) fail(res, what);
  return (res.data ?? {}) as T;
}

/** A WalletProvider backed by the real injected Adena object. */
export function adenaProvider(): WalletProvider {
  const adena = window.adena!;
  return {
    async establish(appName) {
      try {
        await call(adena.AddEstablish(appName), "Connect");
      } catch (e) {
        if (!(e instanceof WalletError && e.type === "ALREADY_CONNECTED")) throw e;
      }
    },
    async getAccount() {
      const d = await call(adena.GetAccount(), "GetAccount");
      if (!d.address) {
        throw new WalletError("No account returned by the wallet", 3002, "NO_ACCOUNT");
      }
      return {
        address: d.address,
        coins: d.coins ?? "0ugnot",
        chainId: d.chainId ?? "",
        accountNumber: d.accountNumber ?? d.account_number ?? "0",
        sequence: d.sequence ?? "0",
      };
    },
    async doContract(tx) {
      const params: { messages: ContractMessage[]; memo?: string } = { messages: tx.messages };
      if (tx.memo !== undefined) params.memo = tx.memo;
      const d = await call(adena.DoContract(params), "Transaction");
      return { hash: normalizeTxHash(d.hash ?? ""), height: d.height ?? "" };
    },
    async switchNetwork(chainId) {
      await call(adena.SwitchNetwork(chainId), "Switch network");
    },
    async addNetwork(network) {
      await call(adena.AddNetwork(network), "Add network");
    },
    onAccountChange(cb) {
      adena.On("changedAccount", cb);
    },
    onNetworkChange(cb) {
      adena.On("changedNetwork", cb);
    },
  };
}

