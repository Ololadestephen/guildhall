import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { ChainTimeProvider } from "./app/chainTime";
import { ToastProvider } from "./app/toast";
import { WalletProvider } from "./app/wallet";
import { Shell } from "./app/Shell";
import { LEGACY_REALM_PATH } from "./chain/config";
import { Landing } from "./pages/Landing";

// Route-level code splitting: the landing page stays in the entry chunk;
// everything else loads on demand so first paint doesn't pay for it.
const Board = lazy(() => import("./pages/Board").then((m) => ({ default: m.Board })));
const QuestDetail = lazy(() => import("./pages/QuestDetailV2").then((m) => ({ default: m.QuestDetailV2 })));
const LegacyQuestDetail = lazy(() => import("./pages/QuestDetail").then((m) => ({ default: m.LegacyQuestDetail })));
const PostQuest = lazy(() => import("./pages/PostQuest").then((m) => ({ default: m.PostQuest })));
const Workers = lazy(() => import("./pages/Workers").then((m) => ({ default: m.Workers })));
const WorkerLedger = lazy(() => import("./pages/WorkerLedger").then((m) => ({ default: m.WorkerLedger })));
const Me = lazy(() => import("./pages/Me").then((m) => ({ default: m.Me })));
const About = lazy(() => import("./pages/About").then((m) => ({ default: m.About })));
const Agents = lazy(() => import("./pages/Agents").then((m) => ({ default: m.Agents })));

// New page opens at the top. Pathname-only dependency: query changes (board
// filters) and in-page #hash anchors keep their position, and POP navigation
// (back/forward) defers to the browser's scroll restoration. Instant scroll —
// no animation, so reduced motion needs no special case.
function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const navType = useNavigationType();
  useEffect(() => {
    if (navType === "POP") return;
    if (!hash) {
      window.scrollTo(0, 0);
      return;
    }
    // A hash navigation (e.g. /about#money from the footer) scrolls to the
    // target instead. Lazy routes mount it a tick late, so retry briefly.
    const id = decodeURIComponent(hash.slice(1));
    let tries = 0;
    let timer = 0;
    const tick = () => {
      const el = document.getElementById(id);
      if (el) el.scrollIntoView();
      else if (++tries < 40) timer = window.setTimeout(tick, 50);
    };
    timer = window.setTimeout(tick, 0);
    return () => window.clearTimeout(timer);
  }, [pathname, hash, navType]);
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <ChainTimeProvider>
        <ToastProvider>
          <WalletProvider>
            <Shell>
              <Suspense fallback={<div style={{ minHeight: "100vh" }} />}>
                <Routes>
                  <Route path="/" element={<Landing />} />
                  <Route path="/quests" element={<Board />} />
                  <Route path="/quests/:id" element={<QuestDetail />} />
                  <Route
                    path="/v1/quests/:id"
                    element={LEGACY_REALM_PATH ? <LegacyQuestDetail /> : <Navigate to="/quests" replace />}
                  />
                  <Route path="/post" element={<PostQuest />} />
                  <Route path="/workers" element={<Workers />} />
                  <Route path="/workers/:address" element={<WorkerLedger />} />
                  <Route path="/me" element={<Me />} />
                  <Route path="/agents" element={<Agents />} />
                  <Route path="/about" element={<About />} />
                  <Route path="*" element={<Landing />} />
                </Routes>
              </Suspense>
            </Shell>
          </WalletProvider>
        </ToastProvider>
      </ChainTimeProvider>
    </BrowserRouter>
  );
}
