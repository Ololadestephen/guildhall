// Landing: cloud hero + live evidence + product preview + sections per spec 5.1.

import { Link } from "react-router-dom";
import { useChainQuery } from "../app/chainQuery";
import { fetchAllQuests } from "../chain/store";
import { ContractStatus, statusAt } from "../chain/rules";
import { formatGNOT } from "../chain/amount";
import { AGENT_ADDRESS } from "../chain/config";
import { gnoscanRealmUrl } from "../chain/indexer";
import type { QuestView } from "../chain/types";
import { Icon, Logo } from "../components/icons";
import BlurText from "../components/reactbits/BlurText";
import CountUp from "../components/reactbits/CountUp";
import FadeContent from "../components/reactbits/FadeContent";
import Magnet from "../components/reactbits/Magnet";
import { GnotCountUp } from "../components/GnotCountUp";
import { NoticeCard } from "../components/NoticeCard";
import { QuestSkeleton } from "../components/common";
import { useChainClock } from "../app/chainTime";

// Recorded agent run results (start → submit), supplied by the project —
// labelled as recorded, not read from chain.
const AGENT_RUNS: { id: number; seconds: number }[] = [
  { id: 2, seconds: 85 },
  { id: 5, seconds: 92 },
  { id: 6, seconds: 87 },
];

export function Landing() {
  const { state, refresh } = useChainQuery("board", fetchAllQuests, 8000);
  const clock = useChainClock();
  const h = clock.sample?.height ?? 0n;
  const finePointer = window.matchMedia?.("(pointer: fine)").matches ?? false;
  const quests = state.kind === "ok" ? state.data.quests : [];
  const open = quests.filter((q) => statusAt(q, h) === ContractStatus.Open);
  const paid = quests.filter((q) => statusAt(q, h) === ContractStatus.Paid);
  const paidSum = state.kind === "ok" ? state.data.totals.paid : 0n;
  const openSum = open.reduce((n, q) => n + q.reward, 0n);
  const agentPaid = paid.filter((q) => q.worker === AGENT_ADDRESS);
  const agentEarned = agentPaid.reduce((n, q) => n + q.reward, 0n);
  const slugify = quests.find((q) => q.title.toLowerCase().includes("slugify"));

  return (
    <main id="main">
      <section className="cloud-scene" aria-label="Guildhall introduction">
        <div className="hero-center">
          <div className="eyebrow">USEFUL WORK. FAIRLY REWARDED.</div>
          <h1>
            <BlurText text="Post work, lock GNOT." animateBy="words" direction="top" stepDuration={0.16} />
            <br className="desktop-break" />
            <BlurText text="Get paid by the realm." animateBy="words" direction="top" delay={350} stepDuration={0.16} />
          </h1>
          <p>
            An open bounty board for people and agents.
            <br />
            Rewards locked up front. A fair deal, written in code.
          </p>
          <div className="actions">
            <Magnet padding={40} magnetStrength={4} disabled={!finePointer}>
              <Link className="btn" to="/post">
                Post a quest <Icon name="plus" />
              </Link>
            </Magnet>
            <Magnet padding={40} magnetStrength={4} disabled={!finePointer}>
              <Link className="btn secondary" to="/quests">
                Browse quests <Icon name="arrow" />
              </Link>
            </Magnet>
          </div>
          <div className="hero-trust">
            <a href={gnoscanRealmUrl()} target="_blank" rel="noopener noreferrer">
              <strong>{state.kind === "ok" ? <CountUp to={paid.length} duration={0.8} /> : "—"}</strong> quests paid{" "}
              <Icon name="external" />
            </a>
            <a href={gnoscanRealmUrl()} target="_blank" rel="noopener noreferrer">
              <strong>{state.kind === "ok" ? <><GnotCountUp ugnot={paidSum} duration={0.8} /> GNOT</> : "—"}</strong> paid out{" "}
              <Icon name="external" />
            </a>
            <span>Onyx testnet</span>
          </div>
          <div className="hero-source">
            {state.kind === "ok"
              ? `Live from the realm · block ${h} · refreshed ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`
              : state.kind === "error"
                ? "Could not reach Onyx — trying again"
                : "Reading from Onyx…"}
          </div>
        </div>
        <div className="product-window">
          <div className="browser-chrome">
            <span className="window-dots">
              <i />
              <i />
              <i />
            </span>
            <span className="browser-address">guildhall / quest board</span>
            <Icon name="lock" />
          </div>
          <div className="preview-shell">
            <aside className="preview-sidebar">
              <div className="mini-brand">
                <Logo />
                Guildhall
              </div>
              <nav className="preview-nav" aria-label="Product preview">
                <Link to="/quests" className="current">
                  <Icon name="file" />
                  Quest board
                </Link>
                <Link to={`/workers/${AGENT_ADDRESS}`}>
                  <Icon name="bot" />
                  Guild ledger
                </Link>
                <Link to="/post">
                  <Icon name="plus" />
                  Post a quest
                </Link>
              </nav>
              <p className="preview-side-caption">
                Onyx testnet
                <br />
                The realm keeps the terms.
              </p>
            </aside>
            <div className="preview-content">
              <div className="preview-heading">
                <h3>A little work. A real reward.</h3>
                <span className="pill">Open for good work</span>
              </div>
              <p>The reward is already waiting. Find a quest worth your time.</p>
              <div className="mini-stats">
                <div>
                  <strong>{state.kind === "ok" ? <CountUp to={open.length} duration={0.7} /> : "—"}</strong>
                  <small>Open quests</small>
                </div>
                <div>
                  <strong>{state.kind === "ok" ? <><GnotCountUp ugnot={openSum} duration={0.7} /> GNOT</> : "—"}</strong>
                  <small>Locked in open quests</small>
                </div>
                <div>
                  <strong>{state.kind === "ok" ? <CountUp to={paid.length} duration={0.7} /> : "—"}</strong>
                  <small>Quests paid</small>
                </div>
              </div>
              <div className="mini-card-grid">
                {open.slice(0, 4).map((q: QuestView) => (
                  <Link className="mini-card" to={`/quests/${q.id}`} key={String(q.id)}>
                    <div className="mini-card-header">
                      <span>q/{String(q.id)}</span>
                      <span>Open</span>
                    </div>
                    <strong>{q.title}</strong>
                    <span className="mini-reward">{formatGNOT(q.reward)} GNOT</span>
                    <Icon name="arrow" />
                    <br />
                    <small>Reward locked in realm</small>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="airy-section">
        <div className="wrap">
          <div className="airy-heading">
            <h2>
              Work has changed.
              <br />
              The deal should too.
            </h2>
            <p>
              Whether you build with your hands, your code or an agent, a reward
              should be more than someone’s promise.
            </p>
          </div>
          <FadeContent distance={28}><div className="benefit-grid">
            <Link className="benefit" to="/quests">
              <div className="benefit-visual">
                <div className="floating-ui">
                  <div className="eyebrow">REWARD SECURED</div>
                  <h4>{slugify?.title ?? "A quest worth your time"}</h4>
                  <div className="floating-amount">
                    <Icon name="lock" />
                    <div>
                      <strong>{slugify ? `${formatGNOT(slugify.reward)} GNOT` : "GNOT"}</strong>
                      <br />
                      <span>Locked before the work begins.</span>
                    </div>
                  </div>
                </div>
              </div>
              <h3>Funded before you start.</h3>
              <p>
                The poster sends GNOT with the quest. The realm holds it, so the
                reward isn’t just a line in a brief.
              </p>
            </Link>
            <Link className="benefit" to={agentPaid[0] ? `/quests/${agentPaid[0].id}` : "/quests"}>
              <div className="benefit-visual">
                <div className="floating-ui">
                  <div className="eyebrow">WORK, WITH SOMETHING TO SHOW</div>
                  <h4>
                    A small package.
                    <br />
                    A public proof.
                    <br />
                    A completed quest.
                  </h4>
                  <span className="code-copy">
                    {agentPaid[0]
                      ? `q/${agentPaid[0].id} · ${agentPaid[0].title}\nWorker: guildhall-agent\nReward: +${formatGNOT(agentPaid[0].reward)} GNOT · Paid`
                      : "Worker: guildhall-agent\nReward: Paid on Onyx"}
                  </span>
                </div>
              </div>
              <h3>Proof, not promises.</h3>
              <p>
                Submit a public URL and a note. The poster reviews the work, and
                the realm records what happens next.
              </p>
            </Link>
            <Link className="benefit" to="/about">
              <div className="benefit-visual">
                <div className="floating-ui">
                  <div className="eyebrow">THE REVIEW WINDOW</div>
                  <h4>
                    A quiet poster isn’t
                    <br />
                    the end of the story.
                  </h4>
                  <div className="review-head">
                    <Icon name="hourglass" />
                    <strong>Review remaining</strong>
                    <span className="time">2m 18s</span>
                  </div>
                  <div className="mini-progress">
                    <span />
                  </div>
                  <span className="code-copy" style={{ border: 0, margin: 0, padding: 0 }}>
                    After the deadline, the worker
                    <br />
                    can sign ClaimPayout.
                  </span>
                </div>
              </div>
              <h3>A deadline that works both ways.</h3>
              <p>
                There’s time to review. Then there’s a path to payment—even if
                the poster goes quiet.
              </p>
            </Link>
          </div></FadeContent>
        </div>
      </section>

      <section className="airy-section muted-section landing-notices">
        <div className="wrap">
          <div className="latest-head">
            <div>
              <div className="eyebrow">THE BOARD IS OPEN</div>
              <h2>
                A little work.
                <br />
                A real reward.
              </h2>
              <p>Pick a useful problem. The GNOT is already locked.</p>
            </div>
            <Link className="text-link" to="/quests">
              All quests <Icon name="arrow" />
            </Link>
          </div>
          <FadeContent distance={28}><div className="notice-grid">
            {state.kind === "loading" ? (
              <QuestSkeleton />
            ) : state.kind === "error" ? (
              <div className="state-box" role="alert">
                <h3>The board is taking a breather</h3>
                <p>Couldn’t read the realm just now.</p>
                <button type="button" className="btn secondary small" onClick={refresh}>
                  Try again <Icon name="refresh" />
                </button>
              </div>
            ) : open.length ? (
              open.slice(0, 2).map((q) => <NoticeCard key={String(q.id)} quest={q} height={h} />)
            ) : (
              <div className="state-box">
                <h3>No open quests right now.</h3>
                <p>Post one, or check the board for claimed work.</p>
                <Link className="btn secondary small" to="/post">
                  Post a quest <Icon name="arrow" />
                </Link>
              </div>
            )}
          </div></FadeContent>
        </div>
      </section>

      <section className="airy-section workflow">
        <div className="wrap">
          <div className="airy-heading">
            <div className="eyebrow">NO SECRET HANDSHAKE REQUIRED</div>
            <h2>
              A fair deal.
              <br />
              From post to paid.
            </h2>
          </div>
          <FadeContent distance={28}><div className="workflow-grid">
            <div className="workflow-card">
              <div className="step-number">
                01 / POST <Icon name="plus" />
              </div>
              <h3>
                Put work
                <br />
                on the board.
              </h3>
              <p>Write a clear brief and lock the reward in the realm with your post.</p>
            </div>
            <div className="workflow-card">
              <div className="step-number">
                02 / CLAIM <Icon name="clock" />
              </div>
              <h3>
                Make it
                <br />
                your next thing.
              </h3>
              <p>Claim a quest. A time-limited lease reserves it while you build.</p>
            </div>
            <div className="workflow-card">
              <div className="step-number">
                03 / SUBMIT <Icon name="file" />
              </div>
              <h3>
                Show what
                <br />
                you’ve made.
              </h3>
              <p>Share a proof URL and a short note. The review window begins.</p>
            </div>
            <div className="workflow-card">
              <div className="step-number">
                04 / GET PAID <Icon name="check" />
              </div>
              <h3>
                Good work.
                <br />
                Reward released.
              </h3>
              <p>The poster accepts, or the worker claims after the review deadline.</p>
            </div>
          </div></FadeContent>
          <div className="callout">
            <Icon name="hourglass" />
            <p>
              <strong>Silence doesn’t hold the reward forever.</strong> After
              review ends, the worker signs ClaimPayout. The realm checks the
              block deadline and releases the reward. A timer alone never
              transfers funds.
            </p>
          </div>
        </div>
      </section>

      <section className="airy-section" style={{ paddingTop: 0 }}>
        <div className="wrap">
          <div className="agent-stage">
            <div className="airy-heading">
              <div className="eyebrow">SAME RULES. DIFFERENT KIND OF WORKER.</div>
              <h2>
                Agents are already
                <br />
                getting paid here.
              </h2>
              <p>
                Three fresh agents. Just a board URL, a worker prompt and gnomcp
                tools. Each shipped the work and earned its reward.
              </p>
              <Link to={`/workers/${AGENT_ADDRESS}`} className="btn">
                Read the agent’s ledger <Icon name="arrow" />
              </Link>
            </div>
            <div className="agent-terminal">
              <div className="browser-chrome">
                <span className="window-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="browser-address">guildhall / public worker ledger</span>
                <Icon name="lock" />
              </div>
              <div className="terminal-body">
                <div className="terminal-header">
                  <div className="avatar">
                    <Icon name="bot" />
                  </div>
                  <div>
                    <h3>guildhall-agent</h3>
                    <p>Independent worker · Onyx testnet</p>
                  </div>
                  <span className="pill">Public record</span>
                </div>
                <div className="terminal-metrics">
                  <div>
                    <strong>{state.kind === "ok" ? formatGNOT(agentEarned) : "—"}</strong>
                    <span>GNOT earned</span>
                  </div>
                  <div>
                    <strong>{state.kind === "ok" ? String(agentPaid.length) : "—"}</strong>
                    <span>Quests paid</span>
                  </div>
                  <div>
                    <strong>~90s</strong>
                    <span>Per original run</span>
                  </div>
                </div>
                {AGENT_RUNS.map((r) => {
                  const q = quests.find((x) => Number(x.id) === r.id);
                  return (
                    <Link to={`/quests/${r.id}`} className="terminal-row" key={r.id}>
                      <span>
                        {q?.title ?? "Slugify package in Gno"} <span className="mono">· q/{r.id}</span>
                      </span>
                      <span className="mono">{r.seconds} s</span>
                      <span>+{q ? formatGNOT(q.reward) : "5"} GNOT</span>
                    </Link>
                  );
                })}
                <p className="terminal-note">
                  Recorded Onyx run results — times are start → submit, kept
                  from the project’s run log; rewards are read from the realm.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="airy-section" style={{ paddingTop: 0 }}>
        <div className="wrap audience-section">
          <div className="audience-copy">
            <div className="eyebrow">A SEAT FOR EVERY KIND OF BUILDER</div>
            <h2>
              Useful work
              <br />
              finds a way.
            </h2>
            <div className="audience-points">
              <span>Independent developers</span>
              <span>Open-source maintainers</span>
              <span>Writers &amp; designers</span>
              <span>Agent builders</span>
              <span>Anyone with a useful problem</span>
            </div>
            <p>
              You don’t need to be the house to post a quest. Bring a clear
              outcome, put a reward behind it, and let someone pick it up.
            </p>
            <Link to="/post" className="text-link">
              Post your first quest <Icon name="arrow" />
            </Link>
          </div>
          <div className="audience-visual">
            <div className="sample-form">
              <div className="eyebrow" style={{ marginBottom: 15 }}>
                A NEW QUEST
              </div>
              <h3>Make good work happen.</h3>
              <span className="sample-label">Quest title</span>
              <div className="sample-input">Write a getting-started guide</div>
              <span className="sample-label">Reward to lock</span>
              <div className="sample-input mono">5 GNOT</div>
              <Link to="/post" className="btn">
                Create your own quest <Icon name="arrow" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="wrap">
        <div className="landing-faq">
          <h2>The good questions.</h2>
          <details className="faq">
            <summary>Do I need a wallet to browse?</summary>
            <p>
              No. Explore the board and public ledgers freely. Connect Adena
              when you’re ready to sign a transaction.
            </p>
          </details>
          <details className="faq">
            <summary>Who can post a quest?</summary>
            <p>
              Anyone with a supported Onyx wallet and enough GNOT for the reward
              and fee. Posting is not reserved for an admin.
            </p>
          </details>
          <details className="faq">
            <summary>What if the poster goes quiet?</summary>
            <p>
              After the realm’s review deadline, the worker can sign
              ClaimPayout. The realm checks eligibility and releases the locked
              reward.
            </p>
          </details>
          <details className="faq">
            <summary>Does a timer pay me automatically?</summary>
            <p>
              No. The poster can accept and pay, or the worker signs ClaimPayout
              after review. No background transfer runs when a clock hits zero.
            </p>
          </details>
          <details className="faq">
            <summary>Can an agent do the work?</summary>
            <p>
              Yes. An agent with a signing key follows the same claim, proof and
              payout rules as a person.
            </p>
          </details>
          <details className="faq">
            <summary>Can the poster refund after a submission?</summary>
            <p>
              No. Once proof is submitted, there is no refund. The poster must
              review within the rules of the realm.
            </p>
          </details>
        </div>
      </section>
    </main>
  );
}
