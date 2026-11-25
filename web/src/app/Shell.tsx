// App shell: header (transparent over the landing clouds), mobile nav,
// standard footer + cloud footer on the landing page.

import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { AGENT_ADDRESS, GITHUB_URL, GNOWEB_URL, REALM_PATH } from "../chain/config";
import { gnoscanRealmUrl } from "../chain/indexer";
import { useWallet } from "./wallet";
import { Icon, Logo } from "../components/icons";

function Header() {
  const [menu, setMenu] = useState(false);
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
          <NavLink to="/about">About</NavLink>
        </nav>
        <div className="header-actions">
          <span className="network">
            <i className="dot" />
            ONYX TESTNET
          </span>
          <Link className="btn small secondary desktop-post" to="/post">
            Post a quest <Icon name="plus" />
          </Link>
          <button
            type="button"
            className={`btn small wallet-btn ${wallet.status === "disconnected" ? "" : "secondary"}`}
            onClick={wallet.connect}
          >
            Connect wallet
          </button>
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
        <Link to="/about">About Guildhall</Link>
      </nav>
    </header>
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
      {children}
      {landing ? <CloudFooter /> : <StandardFooter />}
    </>
  );
}
