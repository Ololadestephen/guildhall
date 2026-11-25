// App shell: header (transparent over the landing clouds), mobile nav,
// standard footer + cloud footer on the landing page.

import { useEffect, useRef, useState } from "react";
import Magnet from "../components/reactbits/Magnet";
import { Link, NavLink, useLocation } from "react-router-dom";
import { AGENT_ADDRESS, CHAIN_NAME, GITHUB_URL, GNOWEB_URL, REALM_PATH } from "../chain/config";
import { gnoscanAccountUrl, gnoscanRealmUrl, gnoscanTxUrl } from "../chain/indexer";
import { useWallet, type Wallet } from "./wallet";
import { useToast } from "./toast";
import { dismissTx, useWatchedTxs } from "./txWatch";
import { addrLabel } from "../components/common";
import { Icon, Logo } from "../components/icons";

// Watched txs stay observable here after the dialog closes — nothing is
// re-sent; this bar only reflects broadcasts that already happened.
function TxBar() {
  const txs = useWatchedTxs();
  if (!txs.length) return null;
  return (
    <div className="tx-bar" role="status" aria-live="polite">
      {txs.map((t) => (
        <div key={t.hash} className={`tx-chip ${t.phase}`}>
          {t.phase === "broadcast" ? <span className="dot" aria-hidden="true" /> : null}
          <span>
            {t.label} —{" "}
            {t.phase === "broadcast"
              ? "broadcasting…"
              : t.phase === "confirmed"
                ? "confirmed"
                : t.phase === "failed"
                  ? "failed on chain"
                  : "confirmation unknown"}
          </span>
          <a href={gnoscanTxUrl(t.hash)} target="_blank" rel="noopener noreferrer" aria-label="View on Gnoscan">
            <Icon name="external" />
          </a>
          {t.phase !== "broadcast" ? (
            <button type="button" className="quiet-button" aria-label="Dismiss" onClick={() => dismissTx(t.hash)}>
              <Icon name="close" />
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function Header() {
  const [menu, setMenu] = useState(false);
  const finePointer = window.matchMedia?.("(pointer: fine)").matches ?? false;
  const wallet = useWallet();
  const loc = useLocation();
  useEffect(() => setMenu(false), [loc.pathname]);

  return (
    <header className="header">
      <div className="wrap header-row">
        <Link className="brand" to="/" aria-label="Guildhall home">
          <Logo />
          Guildhall
        </Link>
        <nav aria-label="Main navigation">
          <NavLink to="/quests">Quest board</NavLink>
          <NavLink to={`/workers/${AGENT_ADDRESS}`}>Guild ledger</NavLink>
          <NavLink to="/agents">For agents</NavLink>
          <NavLink to="/about">About</NavLink>
        </nav>
        <div className="header-actions">
          <span className="network">
            <i className="dot" />
            {CHAIN_NAME.toUpperCase()}
          </span>
          {wallet.status === "connected" && wallet.address ? (
            <WalletMenu wallet={wallet} />
          ) : wallet.status === "wrong-chain" ? (
            <button
              type="button"
              className="btn small secondary wallet-btn"
              onClick={() => void wallet.switchChain()}
            >
              Wrong network
            </button>
          ) : (
            <Magnet padding={24} magnetStrength={4} disabled={!finePointer} wrapperClassName="magnet-inline">
              <button
                type="button"
                className="btn small wallet-btn"
                onClick={wallet.connect}
                disabled={wallet.status === "connecting"}
              >
                {wallet.status === "connecting"
                  ? "Connecting…"
                  : wallet.status === "denied"
                    ? "Retry connect"
                    : "Connect wallet"}
              </button>
            </Magnet>
          )}
          <button
            className="menu-btn"
            type="button"
            aria-label={menu ? "Close navigation" : "Open navigation"}
            aria-expanded={menu}
            onClick={() => setMenu((m) => !m)}
          >
            <Icon name={menu ? "close" : "menu"} />
          </button>
        </div>
      </div>
      <nav className={`mobile-nav ${menu ? "show" : ""}`} aria-label="Mobile navigation">
        <Link to="/quests">Quest board</Link>
        <Link to="/post">Post a quest</Link>
        <Link to={`/workers/${AGENT_ADDRESS}`}>Guild ledger</Link>
        <Link to="/agents">For agents</Link>
        <Link to="/about">About Guildhall</Link>
        {wallet.status === "connected" && wallet.address ? (
          <button type="button" className="mobile-disconnect" onClick={() => { setMenu(false); wallet.disconnect(); }}>
            Disconnect {addrLabel(wallet.address)}
          </button>
        ) : null}
      </nav>
    </header>
  );
}

// Connected wallet header button: opens a small menu (ledger, copy, gnoscan,
// disconnect) instead of linking straight to /me.
function WalletMenu({ wallet }: { wallet: Wallet }) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      const items = Array.from(
        wrapRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
      );
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus();
      } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && items.length) {
        e.preventDefault();
        const i = items.indexOf(document.activeElement as HTMLElement);
        const n = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
        items[n]?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const copyAddr = async () => {
    setOpen(false);
    try {
      await navigator.clipboard.writeText(wallet.address ?? "");
      toast("Address copied.", { kind: "success" });
    } catch {
      toast("Couldn’t copy automatically.", { hint: "Copy the address manually.", kind: "error" });
    }
  };

  return (
    <div className="wallet-menu" ref={wrapRef}>
      <button
        type="button"
        className="btn small secondary wallet-btn"
        ref={btnRef}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        {addrLabel(wallet.address ?? "")} <Icon name="chevron-down" />
      </button>
      {open ? (
        <div className="wallet-dd" role="menu" aria-label="Wallet">
          <Link role="menuitem" to="/me" onClick={() => setOpen(false)}>
            My ledger
          </Link>
          <button type="button" role="menuitem" onClick={() => void copyAddr()}>
            Copy address
          </button>
          <a
            role="menuitem"
            href={gnoscanAccountUrl(wallet.address ?? "")}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
          >
            View on Gnoscan
          </a>
          <div className="wallet-dd-sep" role="separator" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              wallet.disconnect();
            }}
          >
            Disconnect
          </button>
        </div>
      ) : null}
    </div>
  );
}

const realmHttp = `${GNOWEB_URL}/${REALM_PATH.replace(/^gno\.land\//, "")}`;

function StandardFooter() {
  return (
    <footer className="footer">
      <div className="wrap">
        <div className="footer-row">
          <div>
            <Link className="brand" to="/">
              <Logo />
              Guildhall
            </Link>
            <p>Good work deserves a reward.</p>
            <a className="realm-path" href={realmHttp} target="_blank" rel="noopener noreferrer">
              {REALM_PATH} ↗
            </a>
          </div>
          <nav aria-label="Footer navigation">
            <Link to="/quests">Find work</Link>
            <Link to="/agents">For agents</Link>
            <Link to="/about">About</Link>
            <a href={gnoscanRealmUrl()} target="_blank" rel="noopener noreferrer">
              Gnoscan
            </a>
            {GITHUB_URL ? (
              <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                GitHub
              </a>
            ) : null}
          </nav>
        </div>
        <div className="footer-bottom">
          <span>Built for the Gnome Tavern hackathon. Independent of gno.land.</span>
          <span>Reads live from {REALM_PATH} on Onyx testnet.</span>
        </div>
      </div>
    </footer>
  );
}

function CloudFooter() {
  return (
    <footer className="footer cloud-footer">
      <div className="wrap">
        <div className="cloud-footer-top">
          <div className="footer-monogram">
            <Logo />
          </div>
          <div>
            <h2>
              Good work.
              <br />
              Find it here.
            </h2>
            <Link className="btn" to="/quests">
              Explore the board <Icon name="arrow" />
            </Link>
          </div>
        </div>
        <div className="footer-row">
          <div>
            <Link className="brand" to="/">
              Guildhall
            </Link>
            <p>
              An open bounty board for people and agents.
              <br />
              The realm keeps the terms.
            </p>
            <a className="realm-path" href={realmHttp} target="_blank" rel="noopener noreferrer">
              {REALM_PATH} ↗
            </a>
          </div>
          <nav aria-label="Footer navigation">
            <Link to="/quests">Quest board</Link>
            <Link to="/post">Post a quest</Link>
            <Link to="/agents">For agents</Link>
            <Link to="/about">About</Link>
            {GITHUB_URL ? (
              <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
                GitHub
              </a>
            ) : null}
          </nav>
        </div>
        <div className="footer-bottom">
          <span>Independent Gnome Tavern hackathon project. Onyx testnet.</span>
          <span>Live data from the Guildhall realm.</span>
        </div>
      </div>
    </footer>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const loc = useLocation();
  const wallet = useWallet();
  const landing = loc.pathname === "/";
  useEffect(() => {
    document.body.className = landing ? "page-landing" : "";
    return () => {
      document.body.className = "";
    };
  }, [landing]);
  return (
    <>
      <Header />
      {wallet.status === "wrong-chain" ? (
        <div className="wrap">
          <div className="banner error" role="alert" style={{ marginTop: 14 }}>
            <Icon name="alert" />
            <p>
              <strong>Adena is on a different network.</strong>
              <br />
              Signing is paused — switch to {CHAIN_NAME} to post, claim or review.
            </p>
            <button
              type="button"
              className="btn small secondary"
              onClick={() => void wallet.switchChain()}
            >
              Switch
            </button>
          </div>
        </div>
      ) : null}
      {children}
      {landing ? <CloudFooter /> : <StandardFooter />}
      <TxBar />
    </>
  );
}
