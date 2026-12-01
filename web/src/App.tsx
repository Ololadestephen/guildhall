import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { ChainTimeProvider } from "./app/chainTime";
import { ToastProvider } from "./app/toast";
import { WalletProvider } from "./app/wallet";
import { Shell } from "./app/Shell";
import { Landing } from "./pages/Landing";

// Route-level code splitting: the landing page stays in the entry chunk;
// everything else loads on demand so first paint doesn't pay for it.
const Board = lazy(() => import("./pages/Board").then((m) => ({ default: m.Board })));
const QuestDetail = lazy(() => import("./pages/QuestDetailV2").then((m) => ({ default: m.QuestDetailV2 })));
const LegacyQuestDetail = lazy(() => import("./pages/QuestDetail").then((m) => ({ default: m.LegacyQuestDetail })));
const PostQuest = lazy(() => import("./pages/PostQuest").then((m) => ({ default: m.PostQuest })));
const WorkerLedger = lazy(() => import("./pages/WorkerLedger").then((m) => ({ default: m.WorkerLedger })));
const Me = lazy(() => import("./pages/Me").then((m) => ({ default: m.Me })));
const About = lazy(() => import("./pages/About").then((m) => ({ default: m.About })));
const Agents = lazy(() => import("./pages/Agents").then((m) => ({ default: m.Agents })));

// New page opens at the top. Pathname-only dependency: query changes (board
// filters) and in-page #hash anchors keep their position, and POP navigation
// (back/forward) defers to the browser's scroll restoration. Instant scroll —
// no animation, so reduced motion needs no special case.
function ScrollToTop() {
  const { pathname } = useLocation();
  const navType = useNavigationType();
  useEffect(() => {
    if (navType !== "POP") window.scrollTo(0, 0);
  }, [pathname, navType]);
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
                  <Route path="/v1/quests/:id" element={<LegacyQuestDetail />} />
                  <Route path="/post" element={<PostQuest />} />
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
