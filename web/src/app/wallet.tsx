// Wallet state over the injected Adena API. Browsing never needs a wallet;
// signing requires status "connected" on the configured chain.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CHAIN_ID, CHAIN_NAME, RPC_URL } from "../chain/config";
import { fetchBalance } from "../chain/txStatus";
import { isGnoAddress } from "../chain/queries";
import {
  adenaAvailable,
  adenaProvider,
  WalletError,
  type BroadcastResult,
  type ContractTx,
  type WalletProvider as Signer,
} from "../wallet/adena";

export type WalletStatus =
  | "absent" // no window.adena — install prompt
  | "disconnected" // extension present, connection not established
  | "connecting"
  | "denied" // connection rejected by the user
  | "connected" // established and on the right chain
  | "wrong-chain"; // established but on a different chain — banner + no signing

export interface Wallet {
  status: WalletStatus;
  address: string | null;
  chainId: string | null;
  balance: bigint | null;
  /** Ready to sign: connected on the configured chain. */
  ready: boolean;
  /** Present the connect flow (install prompt when Adena is absent). */
  connect: () => void;
  /** Switch Adena to the configured chain; adds the network when unknown. */
  switchChain: () => Promise<void>;
  refreshBalance: () => Promise<void>;
  /** Sign + broadcast. Throws WalletError; only valid when ready. */
  sign: (tx: ContractTx) => Promise<BroadcastResult>;
}

const WalletCtx = createContext<Wallet>({
  status: "disconnected",
  address: null,
  chainId: null,
  balance: null,
  ready: false,
  connect: () => {},
  switchChain: async () => {},
  refreshBalance: async () => {},
  sign: async () => {
    throw new WalletError("wallet not connected", 1000, "NOT_CONNECTED");
  },
});

export function useWallet(): Wallet {
  return useContext(WalletCtx);
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const provider = useMemo<Signer | null>(() => (adenaAvailable() ? adenaProvider() : null), []);
  const [status, setStatus] = useState<WalletStatus>(provider ? "disconnected" : "absent");
  const [address, setAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<string | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const addressRef = useRef<string | null>(null);
  addressRef.current = address;

  const refreshBalance = useCallback(async () => {
    const addr = addressRef.current;
    if (addr && isGnoAddress(addr)) {
      try {
        setBalance(await fetchBalance(addr));
      } catch {
        /* keep last balance */
      }
    }
  }, []);

  const applyAccount = useCallback(
    async (): Promise<void> => {
      if (!provider) return;
      const acct = await provider.getAccount();
      setAddress(acct.address);
      setChainId(acct.chainId);
      setStatus(acct.chainId === CHAIN_ID ? "connected" : "wrong-chain");
      fetchBalance(acct.address)
        .then(setBalance)
        .catch(() => setBalance(null));
    },
    [provider],
  );

  // Establish on first user action; react to account/network changes after.
  useEffect(() => {
    if (!provider) return;
    provider.onAccountChange(() => {
      void applyAccount().catch(() => setStatus("disconnected"));
    });
    provider.onNetworkChange(() => {
      void applyAccount().catch(() => {});
    });
    // If the site was whitelisted before, GetAccount succeeds silently.
    provider
      .getAccount()
      .then(async () => {
        await applyAccount();
      })
      .catch(() => {
        /* not established yet — stay disconnected */
      });
  }, [provider, applyAccount]);

  const connect = useCallback(() => {
    if (!provider) {
      setDialogOpen(true);
      return;
    }
    setStatus("connecting");
    setNotice(null);
    provider
      .establish("Guildhall")
      .then(async () => {
        await applyAccount();
      })
      .catch((e: unknown) => {
        setStatus(e instanceof WalletError && /REJECTED$/.test(e.type) ? "denied" : "disconnected");
        if (e instanceof WalletError && !/REJECTED$/.test(e.type)) setNotice(e.message);
      });
  }, [provider, applyAccount]);

  const switchChain = useCallback(async () => {
    if (!provider) return;
    try {
      await provider.switchNetwork(CHAIN_ID);
    } catch (e) {
      if (e instanceof WalletError && (e.type === "UNADDED_NETWORK" || e.type === "NOT_INITIALIZED_NETWORK")) {
        await provider.addNetwork({ chainId: CHAIN_ID, rpcUrl: RPC_URL, chainName: CHAIN_NAME });
        await provider.switchNetwork(CHAIN_ID);
      } else {
        throw e;
      }
    }
    // Re-verify rather than trusting the switch response.
    await applyAccount();
  }, [provider, applyAccount]);

  const sign = useCallback(
    async (tx: ContractTx): Promise<BroadcastResult> => {
      if (!provider || status !== "connected") {
        throw new WalletError("Connect Adena on the right network first", 1000, "NOT_CONNECTED");
      }
      return provider.doContract(tx);
    },
    [provider, status],
  );

  const value = useMemo<Wallet>(
    () => ({
      status,
      address,
      chainId,
      balance,
      ready: status === "connected",
      connect,
      switchChain,
      refreshBalance,
      sign,
    }),
    [status, address, chainId, balance, connect, switchChain, refreshBalance, sign],
  );

  return (
    <WalletCtx.Provider value={value}>
      {children}
      {dialogOpen ? <WalletDialog onClose={() => setDialogOpen(false)} /> : null}
      {notice ? (
        <div className="banner" role="alert" style={{ margin: "12px auto", maxWidth: 1200 }}>
          <p>{notice}</p>
        </div>
      ) : null}
    </WalletCtx.Provider>
  );
}

function WalletDialog({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wallet-dialog-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="wallet-dialog-title">Connect a wallet</h2>
        <p>
          Guildhall signs transactions with Adena on {CHAIN_NAME}. Browsing, the
          board and public ledgers work without it — a wallet is only needed to
          post, claim, submit, review or claim a payout.
        </p>
        <div className="provider">
          <strong>Adena</strong>
          <small>The Gno.land wallet extension.</small>
          <a
            className="btn secondary small"
            href="https://www.adena.app/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Get Adena
          </a>
        </div>
        <div className="actions" style={{ marginTop: 18 }}>
          <button type="button" className="btn secondary full" onClick={onClose}>
            Keep browsing
          </button>
        </div>
      </div>
    </div>
  );
}
