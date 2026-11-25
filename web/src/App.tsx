import { BrowserRouter, Route, Routes } from "react-router-dom";
import { ChainTimeProvider } from "./app/chainTime";
import { ToastProvider } from "./app/toast";
import { WalletProvider } from "./app/wallet";
import { Shell } from "./app/Shell";
import { Landing } from "./pages/Landing";
import { Board } from "./pages/Board";
import { QuestDetail } from "./pages/QuestDetail";
import { PostQuest } from "./pages/PostQuest";
import { WorkerLedger } from "./pages/WorkerLedger";
import { Me } from "./pages/Me";
import { About } from "./pages/About";

export default function App() {
  return (
    <BrowserRouter>
      <ChainTimeProvider>
        <ToastProvider>
          <WalletProvider>
            <Shell>
              <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/quests" element={<Board />} />
                <Route path="/quests/:id" element={<QuestDetail />} />
                <Route path="/post" element={<PostQuest />} />
                <Route path="/workers/:address" element={<WorkerLedger />} />
                <Route path="/me" element={<Me />} />
                <Route path="/about" element={<About />} />
                <Route path="*" element={<Landing />} />
              </Routes>
            </Shell>
          </WalletProvider>
        </ToastProvider>
      </ChainTimeProvider>
    </BrowserRouter>
  );
}
