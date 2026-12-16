/**
 * Yandex Metrika goals. The counter itself is loaded in index.html (not on localhost);
 * when it is absent, every call here does nothing.
 *
 * Goals to create in Metrika (Настройки → Цели → «JavaScript-событие», identifier = name):
 *   step_size, step_gifts, step_card, step_review — builder funnel (step 1 is open on load, so it has none)
 *   gift_added       — a gift was put in the box
 *   order_attempt    — «Заказать» pressed
 *   order_invalid    — pressed with unfilled fields
 *   order_failed     — the order could not be placed (network, stock)
 *   order_placed     — order saved and WhatsApp opened (main conversion)
 *   whatsapp_click   — any other WhatsApp link (header, hits, footer)
 *   cta_constructor  — a «собрать бокс» button that leads to the builder
 */
export const METRIKA_ID = 115143572;

type Ym = (id: number, method: string, ...args: unknown[]) => void;

export function goal(name: string, params?: Record<string, unknown>): void {
  const ym = (window as unknown as { ym?: Ym }).ym;
  if (typeof ym === "function") ym(METRIKA_ID, "reachGoal", name, params);
}

/** Builder step index → goal name; the first step is shown on load, so it is not a goal. */
export const STEP_GOALS = [null, "step_size", "step_gifts", "step_card", "step_review"] as const;

/** One document-level listener for plain links: WhatsApp and builder CTAs. */
export function trackLinkGoals(): void {
  document.addEventListener(
    "click",
    (e) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!a) return;
      const href = a.getAttribute("href") ?? "";
      if (href.includes("wa.me/")) goal("whatsapp_click");
      else if (href === "#constructor") goal("cta_constructor");
    },
    { capture: true },
  );
}
