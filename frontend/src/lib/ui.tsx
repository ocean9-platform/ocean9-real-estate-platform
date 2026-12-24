import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";
import type { Meta } from "./types";

/** Small global helpers: toast messages + cities/localities loaded once. */
interface Toast {
  id: number;
  text: string;
  kind: "ok" | "error" | "";
}
interface UiCtx {
  toast: (text: string, kind?: Toast["kind"]) => void;
  meta: Meta | null;
}
const Ctx = createContext<UiCtx>(null as never);
export const useUi = () => useContext(Ctx);

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);

  useEffect(() => {
    api.get<Meta>("/api/public/meta").then(setMeta).catch(() => undefined);
  }, []);

  const toast = useCallback((text: string, kind: Toast["kind"] = "") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  return (
    <Ctx.Provider value={{ toast, meta }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
