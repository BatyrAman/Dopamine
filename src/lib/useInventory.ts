/**
 * Live inventory from Supabase: loads public.inventory_items once, then follows every
 * change (orders, admin edits) through Realtime, so all open pages see the same stock.
 * A failed load is retried on its own (sooner when the connection comes back), so a short
 * Supabase or network outage heals without the customer doing anything.
 */
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { applyChange, type InventoryRow } from "./stock";

export type InventoryState = { status: "loading" | "ready" | "error"; rows: InventoryRow[] };

let channelSeq = 0;

/** Wait before retry number `n` (0-based): 2 s, 4 s, 8 s, 16 s, then every 30 s. */
export const retryDelay = (n: number) => Math.min(30_000, 2_000 * 2 ** n);
/** Failed tries shown as "loading" before the page admits there is a problem. */
const QUIET_FAILURES = 2;

export function useInventory(): InventoryState & { reload: () => void } {
  const [state, setState] = useState<InventoryState>({ status: "loading", rows: [] });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      clearTimeout(timer);
      const { data, error } = await supabase.from("inventory_items").select("*").order("sort").order("id");
      if (!alive) return;
      if (!error) {
        failures = 0;
        setState({ status: "ready", rows: data as InventoryRow[] });
        return;
      }
      failures++;
      // keep what we have; with nothing yet, say so only after a couple of quiet retries
      setState((s) => ({ status: s.rows.length ? "ready" : failures > QUIET_FAILURES ? "error" : "loading", rows: s.rows }));
      timer = setTimeout(load, retryDelay(failures - 1));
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
    window.addEventListener("online", load);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", load);
      supabase.removeChannel(channel);
    };
  }, [attempt]);

  return { ...state, reload: () => setAttempt((n) => n + 1) };
}
