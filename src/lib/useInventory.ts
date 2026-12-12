/**
 * Live inventory from Supabase: loads public.inventory_items once, then follows every
 * change (orders, admin edits) through Realtime, so all open pages see the same stock.
 */
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { applyChange, type InventoryRow } from "./stock";

export type InventoryState = { status: "loading" | "ready" | "error"; rows: InventoryRow[] };

let channelSeq = 0;

export function useInventory(): InventoryState & { reload: () => void } {
  const [state, setState] = useState<InventoryState>({ status: "loading", rows: [] });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const { data, error } = await supabase.from("inventory_items").select("*").order("sort").order("id");
      if (!alive) return;
      if (error) setState((s) => ({ status: s.rows.length ? "ready" : "error", rows: s.rows }));
      else setState({ status: "ready", rows: data as InventoryRow[] });
    };

    const channel = supabase
      .channel(`inventory-${++channelSeq}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "inventory_items" }, (payload) => {
        setState((s) => ({ status: "ready", rows: applyChange(s.rows, payload as never) }));
      })
      .subscribe((status) => {
        // (re)load after (re)connecting, so nothing missed while offline
        if (status === "SUBSCRIBED") load();
      });
    load();

    // a tab that slept in the background catches up when it is shown again
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [attempt]);

  return { ...state, reload: () => setAttempt((n) => n + 1) };
}
