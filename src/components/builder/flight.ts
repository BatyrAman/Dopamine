/**
 * "Invisible hand": when a gift is added, a copy of it is lifted off its card, carried along
 * an arc and set down in the exact spot the packer chose for it in the box, changing on the
 * way from the round catalogue picture to the gift's real footprint. Pure DOM + Web
 * Animations, so React only has to say which piece is new (queueFlight) and when the box has
 * rendered it (runFlights).
 */

type Pending = { key: string; from: DOMRect; color: string };
let pending: Pending[] = [];

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Where a flight starts: the picture of the card or row the button belongs to. */
export function flySource(e: { currentTarget: Element }): Element {
  return e.currentTarget.closest("[data-fly-from]")?.querySelector("[data-fly-src]") ?? e.currentTarget;
}

/** Remember that piece `key` is about to appear; `from` is where it is picked up. */
export function queueFlight(key: string, from: Element | null | undefined) {
  if (!from || reducedMotion()) return;
  pending.push({ key, from: from.getBoundingClientRect(), color: getComputedStyle(from).backgroundColor });
}

/** Call right after the box has rendered the new pieces (useLayoutEffect). */
export function runFlights() {
  const list = pending;
  pending = [];
  for (const p of list) {
    const target = mostVisible(document.querySelectorAll<HTMLElement>(`[data-piece="${CSS.escape(p.key)}"]`));
    if (target) fly(p, target, false);
    else {
      const fallback = mostVisible(document.querySelectorAll<HTMLElement>("[data-flight-fallback]"));
      if (fallback) fly(p, fallback, true);
    }
  }
}

function mostVisible(els: NodeListOf<HTMLElement>): HTMLElement | null {
  let best: HTMLElement | null = null;
  let bestArea = 0;
  els.forEach((el) => {
    const r = el.getBoundingClientRect();
    const w = Math.min(r.right, innerWidth) - Math.max(r.left, 0);
    const h = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    const area = w > 0 && h > 0 ? w * h : 0;
    if (area > bestArea) {
      best = el;
      bestArea = area;
    }
  });
  return best;
}

type Frame = { cx: number; cy: number; w: number; h: number; rot: number; radius: string; shadow: string; opacity?: number; offset: number };

function fly(p: Pending, target: HTMLElement, intoBar: boolean) {
  const f = p.from;
  const t = target.getBoundingClientRect();
  const start = { cx: f.left + f.width / 2, cy: f.top + f.height / 2, w: f.width, h: f.height };
  const end = intoBar
    ? { cx: t.left + t.width / 2, cy: t.top + t.height / 2, w: 22, h: 22 }
    : { cx: t.left + t.width / 2, cy: t.top + t.height / 2, w: t.width, h: t.height };

  // the hand lifts the gift, carries it over an arc, lowers it into place
  const lift = { cx: start.cx, cy: start.cy - 18 };
  const above = { cx: end.cx, cy: end.cy - (intoBar ? 0 : 26) };
  const peak = { cx: (lift.cx + above.cx) / 2, cy: Math.max(12, Math.min(lift.cy, above.cy) - 90) };
  const bez = (k: number) => ({
    cx: (1 - k) ** 2 * lift.cx + 2 * (1 - k) * k * peak.cx + k ** 2 * above.cx,
    cy: (1 - k) ** 2 * lift.cy + 2 * (1 - k) * k * peak.cy + k ** 2 * above.cy,
  });
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
  const held = "0 26px 34px rgba(58,35,64,.30)";
  const resting = "0 3px 6px rgba(58,35,64,.22)";
  const carryW = end.w * (intoBar ? 1 : 1.08);
  const carryH = end.h * (intoBar ? 1 : 1.08);

  const frames: Frame[] = [
    { ...start, rot: 0, radius: "50%", shadow: "0 2px 4px rgba(58,35,64,.18)", offset: 0 },
    { ...lift, w: start.w * 1.12, h: start.h * 1.12, rot: -7, radius: "42%", shadow: held, offset: 0.14 },
    ...[0.3, 0.55, 0.8].map((k, i) => ({
      ...bez(k),
      w: lerp(start.w * 1.12, carryW, k),
      h: lerp(start.h * 1.12, carryH, k),
      rot: lerp(-7, 4, k),
      radius: i === 0 ? "30%" : "10px",
      shadow: held,
      offset: 0.14 + k * 0.62,
    })),
    { ...above, w: carryW, h: carryH, rot: 2, radius: "8px", shadow: held, offset: 0.78 },
    intoBar
      ? { ...end, rot: 0, radius: "50%", shadow: resting, opacity: 0, offset: 1 }
      : { ...end, w: end.w * 1.03, h: end.h * 0.94, rot: 0, radius: "6px", shadow: resting, offset: 0.92 },
    ...(intoBar ? [] : [{ ...end, rot: 0, radius: "6px", shadow: resting, offset: 1 }]),
  ];

  const ghost = document.createElement("div");
  ghost.setAttribute("aria-hidden", "true");
  Object.assign(ghost.style, {
    position: "fixed",
    left: "0",
    top: "0",
    zIndex: "60",
    pointerEvents: "none",
    background: p.color,
    border: "1.5px solid rgba(255,255,255,.7)",
    boxSizing: "border-box",
    willChange: "transform, width, height",
  });
  document.body.appendChild(ghost);
  if (!intoBar) target.style.visibility = "hidden";

  const dist = Math.hypot(end.cx - start.cx, end.cy - start.cy);
  const anim = ghost.animate(
    frames.map((fr) => ({
      offset: fr.offset,
      width: `${fr.w}px`,
      height: `${fr.h}px`,
      transform: `translate(${fr.cx - fr.w / 2}px, ${fr.cy - fr.h / 2}px) rotate(${fr.rot}deg)`,
      borderRadius: fr.radius,
      boxShadow: fr.shadow,
      opacity: fr.opacity ?? 1,
      easing: "ease-in-out",
    })),
    { duration: Math.min(1150, 700 + dist * 0.35), fill: "forwards" },
  );
  const done = () => {
    ghost.remove();
    target.style.visibility = "";
    target.animate(
      intoBar
        ? [{ transform: "scale(1)" }, { transform: "scale(1.08)" }, { transform: "scale(1)" }]
        : [{ transform: "translateY(-2px)" }, { transform: "translateY(1px) scaleY(.97)" }, { transform: "none" }],
      { duration: 260, easing: "ease-out" },
    );
  };
  anim.onfinish = done;
  anim.oncancel = done;
}
