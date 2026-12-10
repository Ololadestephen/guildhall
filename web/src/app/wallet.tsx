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
import { friendlyError } from "../wallet/errors";
import { useToast } from "./toast";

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
  /** Forget the local session (Adena has no disconnect API). */
  disconnect: () => void;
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
  disconnect: () => {},
  switchChain: async () => {},
  refreshBalance: async () => {},
  sign: async () => {
    throw new WalletError("wallet not connected", 1000, "NOT_CONNECTED");
  },
});

export function useWallet(): Wallet {
  return useContext(WalletCtx);
}

// Adena's injected API has no disconnect: this flag is the app's record of an
// explicit disconnect, so the silent whitelisted restore + change events below
// don't snap straight back to connected.
const DISCONNECT_KEY = "guildhall.walletDisconnected";

export function isWalletDisconnected(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(DISCONNECT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setWalletDisconnected(v: boolean): void {
  try {
    if (typeof localStorage === "undefined") return;
    if (v) localStorage.setItem(DISCONNECT_KEY, "1");
    else localStorage.removeItem(DISCONNECT_KEY);
  } catch {
    /* storage unavailable — session-scoped disconnect still works */
  }
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [provider, setProvider] = useState<Signer | null>(() => (adenaAvailable() ? adenaProvider() : null));
  const [status, setStatus] = useState<WalletStatus>(provider ? "disconnected" : "absent");

  // Adena injects window.adena after the page starts, so a single check at
  // mount can miss it. Shared by the poll below, connect() and the dialog's
  // "Check again" — returns the provider when found, null otherwise.
  const detectAdena = useCallback((): Signer | null => {
    if (!adenaAvailable()) return null;
    const p = adenaProvider();
    setProvider(p);
    setStatus((s) => (s === "absent" ? "disconnected" : s));
    return p;
  }, []);

  useEffect(() => {
    if (provider) return;
    let tries = 0;
    const timer = setInterval(() => {
      if (detectAdena() || ++tries >= 30) {
        clearInterval(timer);
      }
    }, 200);
    return () => clearInterval(timer);
  }, [provider, detectAdena]);
  const [address, setAddress] = useState<string | null>(null);
  const [chainId, setChainId] = useState<string | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const { toast } = useToast();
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
    async (pv: Signer | null = provider): Promise<void> => {
      if (!pv) return;
      const acct = await pv.getAccount();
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
      if (isWalletDisconnected()) return;
      void applyAccount().catch(() => setStatus("disconnected"));
    });
    provider.onNetworkChange(() => {
      if (isWalletDisconnected()) return;
      void applyAccount().catch(() => {});
    });
    // If the site was whitelisted before, GetAccount succeeds silently — but
    // never after an explicit disconnect.
    if (isWalletDisconnected()) return;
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
    // Late injection: re-check at the moment of intent, not only at mount.
    const p = provider ?? detectAdena();
    if (!p) {
      setDialogOpen(true);
      return;
    }
    setWalletDisconnected(false);
    setStatus("connecting");
    p
      .establish("Guildhall")
      .then(async () => {
        await applyAccount(p);
      })
      .catch((e: unknown) => {
        const rejected = e instanceof WalletError && /REJECTED$/.test(e.type);
        setStatus(rejected ? "denied" : "disconnected");
        if (e instanceof WalletError && !rejected) {
          const f = friendlyError(e);
          toast(f.title, { hint: f.hint, kind: "error" });
        }
      });
  }, [provider, detectAdena, applyAccount, toast]);

  const disconnect = useCallback(() => {
    setWalletDisconnected(true);
    setAddress(null);
    setChainId(null);
    setBalance(null);
    setStatus(provider ? "disconnected" : "absent");
    toast("Wallet disconnected.", {
      hint: "To revoke access completely, remove this site under Adena’s Connected sites.",
      kind: "info",
    });
  }, [provider, toast]);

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
      disconnect,
      switchChain,
      refreshBalance,
      sign,
    }),
    [status, address, chainId, balance, connect, disconnect, switchChain, refreshBalance, sign],
  );

  return (
    <WalletCtx.Provider value={value}>
      {children}
      {dialogOpen ? (
        <WalletDialog
          detected={provider !== null}
          onConnect={() => {
            connect();
            setDialogOpen(false);
          }}
          onCheckAgain={detectAdena}
          onClose={() => setDialogOpen(false)}
        />
      ) : null}
    </WalletCtx.Provider>
  );
}

function WalletDialog({
  detected,
  onConnect,
  onCheckAgain,
  onClose,
}: {
  detected: boolean;
  onConnect: () => void;
  onCheckAgain: () => void;
  onClose: () => void;
}) {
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
          board and public ledgers work without it. A wallet is only needed to
          post, claim, submit, review or claim a payout.
        </p>
        <div className={detected ? "provider" : "provider missing"}>
          <div className="provider-text">
            <strong>Adena</strong>
            <small>
              {detected
                ? "The Gno.land wallet extension."
                : "Adena isn’t detected in this browser. Install it, then reload this page."}
            </small>
          </div>
          {detected ? (
            <button type="button" className="btn small" onClick={onConnect}>
              Connect Adena
            </button>
          ) : (
            <span className="provider-actions">
              <a
                className="btn secondary small"
                href="https://www.adena.app/"
                target="_blank"
                rel="noopener noreferrer"
              >
                Get Adena
              </a>
              <button type="button" className="quiet-button" onClick={onCheckAgain}>
                Check again
              </button>
            </span>
          )}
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
