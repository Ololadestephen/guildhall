// /me — resolves to the connected address's ledger. Wallet is a stub for now,
// so this shows the connect prompt (spec: connect on write, browse freely).

import { useWallet } from "../app/wallet";
import { Link } from "react-router-dom";
import { Icon } from "../components/icons";

export function Me() {
  const wallet = useWallet();
  return (
    <main id="main" className="wrap narrow">
      <div className="page-title">
        <div>
          <div className="eyebrow brass">MY LEDGER</div>
          <h1>
            Your page in <em>the book.</em>
          </h1>
        </div>
      </div>
      <div className="state-box">
        <div className="state-symbol">
          <Icon name="wallet" />
        </div>
        <h3>Connect to see your ledger</h3>
        <p>
          Your ledger resolves your connected address — earnings, work in
          progress and posted quests, straight from the realm. Connect Adena
          when wallet support lands, or open any public ledger in the meantime.
        </p>
        <div className="actions" style={{ justifyContent: "center", marginTop: 18 }}>
          <button type="button" className="btn" onClick={wallet.connect}>
            Connect wallet
          </button>
          <Link to="/quests" className="btn secondary">
            Browse the board
          </Link>
        </div>
      </div>
    </main>
  );
}
