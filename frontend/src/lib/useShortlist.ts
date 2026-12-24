import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { useAuth } from "./auth";
import { useUi } from "./ui";

/** Shortlist state shared by cards: loads once for signed-in users, toggles optimistically. */
export function useShortlist() {
  const { user } = useAuth();
  const { toast } = useUi();
  const [ids, setIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!user) return setIds(new Set());
    api.get<{ id: number }[]>("/api/account/shortlist").then((r) => setIds(new Set(r.map((x) => x.id)))).catch(() => undefined);
  }, [user]);

  const toggle = useCallback(
    async (id: number) => {
      const on = ids.has(id);
      setIds((s) => {
        const n = new Set(s);
        on ? n.delete(id) : n.add(id);
        return n;
      });
      try {
        if (on) await api.del(`/api/account/shortlist/${id}`);
        else await api.put(`/api/account/shortlist/${id}`);
      } catch {
        toast("Could not update shortlist", "error");
        setIds((s) => {
          const n = new Set(s);
          on ? n.add(id) : n.delete(id);
          return n;
        });
      }
    },
    [ids, toast],
  );

  return { has: (id: number) => ids.has(id), toggle };
}
