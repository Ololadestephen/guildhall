// Transient notifications: a stacked toast rail fixed top-right under the
// header. Auto-dismiss after 6 s (paused while hovered/focused), max 3
// visible, errors get a close button. Live regions: role="status" (polite)
// for info/success, role="alert" for errors. Persistent states (wrong-network
// banner, field errors, the tx dialog's step state, page error cards) stay
// where they are — this is only for transient notices.

import AnimatedList from "../components/reactbits/AnimatedList";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

export type ToastKind = "info" | "success" | "error";

export interface ToastInput {
  title: string;
  hint?: string | undefined;
  kind?: ToastKind | undefined;
}

interface ToastItem {
  id: number;
  title: string;
  hint?: string | undefined;
  kind: ToastKind;
}

const DURATION_MS = 6000;
const MAX_VISIBLE = 3;

type Push = (input: ToastInput) => void;

const ToastCtx = createContext<{ toast: (title: string, opts?: Omit<ToastInput, "title">) => void }>({
  toast: () => {},
});
export const useToast = () => useContext(ToastCtx);

// Module-level bridge so non-hook code (chainQuery's fetch loop) can notify.
let emit: Push | null = null;
export function emitToast(input: ToastInput) {
  emit?.(input);
}

function ToastCard({ item, onDone }: { item: ToastItem; onDone: () => void }) {
  const remaining = useRef(DURATION_MS);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = () => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };
  const arm = () => {
    if (remaining.current <= 0) {
      onDone();
      return;
    }
    startedAt.current = Date.now();
    timer.current = setTimeout(onDone, remaining.current);
  };
  const pause = () => {
    if (timer.current === null) return;
    clear();
    remaining.current -= Date.now() - startedAt.current;
  };

  useEffect(() => {
    arm();
    return clear;
  }, []);

  return (
    <div
      className={`toast ${item.kind}`}
      role={item.kind === "error" ? "alert" : "status"}
      onMouseEnter={pause}
      onMouseLeave={arm}
      onFocus={pause}
      onBlur={arm}
    >
      <span className="toast-title">{item.title}</span>
      {item.hint ? <span className="toast-hint">{item.hint}</span> : null}
      {item.kind === "error" ? (
        <button type="button" className="toast-close" aria-label="Dismiss" onClick={onDone}>
          ×
        </button>
      ) : null}
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const push = useCallback<Push>((input) => {
    setItems((prev) =>
      [...prev, { id: nextId.current++, ...input, kind: input.kind ?? "info" }].slice(
          -MAX_VISIBLE,
        ),
    );
  }, []);

  useEffect(() => {
    emit = push;
    return () => {
      emit = null;
    };
  }, [push]);

  const toast = useCallback(
    (title: string, opts?: Omit<ToastInput, "title">) => push({ title, ...opts }),
    [push],
  );

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastCtx.Provider value={{ toast }}>
      {children}
      <div className="toast-stack">
        <AnimatedList
          items={items}
          renderItem={(item) => {
            const t = item as ToastItem;
            return <ToastCard item={t} onDone={() => dismiss(t.id)} />;
          }}
          animation="slide"
          stagger={0.08}
          frame={false}
          showGradients={false}
          displayScrollbar={false}
          selectOnHover={false}
          enableArrowNavigation={false}
          theme="light"
          itemClassName="toast-al-item"
          className="toast-al"
          width="100%"
        />
      </div>
    </ToastCtx.Provider>
  );
}
