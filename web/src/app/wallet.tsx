// Wallet placeholder. Real Adena integration lands in the write milestone;
// everything reads as disconnected and Connect opens the Adena install path
// per spec §6 ("Adena absent: install prompt + browse path").

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { CHAIN_NAME } from "../chain/config";

export interface Wallet {
  status: "disconnected";
  address: string | null;
  connect: () => void;
}

const WalletCtx = createContext<Wallet>({
  status: "disconnected",
  address: null,
  connect: () => {},
});

export function useWallet(): Wallet {
  return useContext(WalletCtx);
}

const WalletDialogCtx = createContext<{ open: () => void }>({ open: () => {} });
export const useWalletDialog = () => useContext(WalletDialogCtx);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const connect = useCallback(() => setDialogOpen(true), []);
  const open = useCallback(() => setDialogOpen(true), []);

  return (
    <WalletCtx.Provider value={{ status: "disconnected", address: null, connect }}>
      <WalletDialogCtx.Provider value={{ open }}>
        {children}
        {dialogOpen ? <WalletDialog onClose={() => setDialogOpen(false)} /> : null}
      </WalletDialogCtx.Provider>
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
          Guildhall signs transactions with Adena on {CHAIN_NAME}. Wallet
          support arrives with the write milestone — browsing, the board and
          public ledgers work today without it.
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
