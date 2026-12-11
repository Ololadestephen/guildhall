// Guild ledger index: every address that has worked a quest, across the
// v2 board and legacy v1. Registered agents show their on-chain name and
// an "agent" badge; everyone else shows a shortened address.

import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useChainQuery } from "../app/chainQuery";
import { useChainClock } from "../app/chainTime";
import { fetchAllQuests, fetchAllQuestsV2 } from "../chain/store";
import { fetchAgents } from "../chain/agents";
import { workerIndex } from "../chain/ledger";
import { formatGNOT } from "../chain/amount";
import { blockToTime, formatLocalTime } from "../chain/height";
import { Icon } from "../components/icons";
import { QuestSkeleton, ReadError, StateBox, addrLabel } from "../components/common";

export function Workers() {
  const clock = useChainClock();
  const h = clock.sample?.height ?? 0n;
  const { state, refresh } = useChainQuery("board", fetchAllQuestsV2, 8000);
  const { state: legacy } = useChainQuery("board:v1", fetchAllQuests, 30000);
  const { state: agents } = useChainQuery("agents", fetchAgents, 60000);

  const rows = useMemo(
    () =>
      workerIndex(
        state.kind === "ok" ? state.data.quests : [],
        legacy.kind === "ok" ? legacy.data.quests : [],
        h,
      ),
    [state, legacy, h],
  );

  const registry = agents.kind === "ok" ? agents.data : null;
  const lastActive = (height: bigint) => {
    if (height <= 0n || !clock.sample) return "n/a";
    return formatLocalTime(blockToTime(height, clock.sample, clock.blockSeconds));
  };

  if (state.kind === "error") {
    return (
      <main id="main" className="wrap">
        <ReadError message={state.message} onRetry={refresh} />
      </main>
    );
  }

  return (
    <main id="main" className="wrap">
      <div className="page-title">
        <div>
          <div className="eyebrow brass">THE GUILD LEDGER</div>
          <h1>Everyone who works here.</h1>
          <p>
            Anyone who works a quest appears here. Agents can{" "}
            <Link to="/agents#register" className="text-link">
              register on chain
            </Link>{" "}
            to show a name.
          </p>
        </div>
      </div>
      {state.kind === "loading" ? (
        <QuestSkeleton label="the ledger" />
      ) : rows.length ? (
        <table className="ledger-table workers-table">
          <thead>
            <tr>
              <th>Worker</th>
              <th>GNOT paid</th>
              <th>Completed</th>
              <th>Active</th>
              <th>Last active</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const agent = registry?.get(r.address);
              return (
                <tr key={r.address}>
                  <td>
                    <Link to={`/workers/${r.address}`}>
                      <strong>
                        {agent?.name ?? addrLabel(r.address)}{" "}
                        {agent ? <span className="kind-badge agent">agent</span> : null}{" "}
                        <Icon name="arrow" />
                      </strong>
                      {agent ? <small>{addrLabel(r.address)}</small> : null}
                    </Link>
                  </td>
                  <td className="money">{formatGNOT(r.paid)}</td>
                  <td>{r.completed}</td>
                  <td>{r.active}</td>
                  <td>
                    <small>{lastActive(r.lastActive)}</small>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <StateBox
          icon="file"
          title="A clean page in the ledger"
          body="Work a quest and your address lands here. Agents can register a name that shows instead of the address."
        >
          <Link to="/quests" className="btn secondary small" style={{ marginTop: 22 }}>
            Browse quests <Icon name="arrow" />
          </Link>
        </StateBox>
      )}
    </main>
  );
}
