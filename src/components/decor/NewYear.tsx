/**
 * New Year decorations: string of lights, the hero tree scene and a reusable gift box.
 * Bulbs twinkle via the `.bulb` class in index.css (off for prefers-reduced-motion).
 */

const LIGHTS = ["#e8789c", "#f6cf7a", "#8fc7ae", "#b9a8ea", "#9cc8e8"];

type Pt = { x: number; y: number };
const quad = (a: Pt, c: Pt, b: Pt, t: number): Pt => ({
  x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t ** 2 * b.x,
  y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t ** 2 * b.y,
});

function Bulb({ x, y, i, r = 6 }: { x: number; y: number; i: number; r?: number }) {
  const color = LIGHTS[i % LIGHTS.length];
  return (
    <g className="bulb" style={{ color, ["--i" as string]: i }}>
      <rect x={x - r * 0.45} y={y - r * 0.2} width={r * 0.9} height={r * 0.7} rx={1.5} fill="#5d6b66" />
      <ellipse cx={x} cy={y + r * 1.25} rx={r * 0.75} ry={r * 1.05} fill={color} />
    </g>
  );
}

/** Garland strung across the page: fixed-size swoops, cropped (not squashed) on narrow screens. */
export function Garland({ className = "" }: { className?: string }) {
  const swoop = 240;
  const count = 7;
  const segs = Array.from({ length: count }, (_, s) => {
    const a = { x: s * swoop - 60, y: 6 };
    const b = { x: (s + 1) * swoop - 60, y: 6 };
    const c = { x: (a.x + b.x) / 2, y: 58 };
    return { a, b, c };
  });
  let n = 0;
  return (
    <svg
      viewBox="0 0 1440 70"
      preserveAspectRatio="xMidYMin slice"
      className={`pointer-events-none block h-[56px] w-full ${className}`}
      aria-hidden="true"
    >
      {segs.map(({ a, b, c }, s) => (
        <g key={s}>
          <path d={`M${a.x} ${a.y} Q${c.x} ${c.y} ${b.x} ${b.y}`} fill="none" stroke="#5d6b66" strokeWidth="1.6" />
          {[0.18, 0.38, 0.62, 0.82].map((t) => {
            const p = quad(a, c, b, t);
            return <Bulb key={t} x={p.x} y={p.y} i={n++} />;
          })}
        </g>
      ))}
    </svg>
  );
}

/** Gift box with lid, ribbon and bow. */
export function GiftBox({
  body,
  lid,
  ribbon,
  className = "",
  ...place
}: {
  body: string;
  lid: string;
  ribbon: string;
  className?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}) {
  return (
    <svg viewBox="0 0 120 112" className={className} aria-hidden="true" {...place}>
      <path d="M60 30 C44 6 26 20 44 28 Z" fill="none" stroke={ribbon} strokeWidth="7" strokeLinejoin="round" />
      <path d="M60 30 C76 6 94 20 76 28 Z" fill="none" stroke={ribbon} strokeWidth="7" strokeLinejoin="round" />
      <rect x="14" y="46" width="92" height="60" rx="7" fill={body} />
      <rect x="14" y="46" width="92" height="7" fill="#000" opacity=".07" />
      <rect x="6" y="28" width="108" height="22" rx="6" fill={lid} />
      <rect x="53" y="28" width="14" height="78" fill={ribbon} />
      <circle cx="60" cy="29" r="6" fill={ribbon} />
    </svg>
  );
}

/** Hero scene: a soft spruce with lights, a star and gifts underneath. 560×520 artboard. */
export function TreeScene({ label = "Шамдары бар шырша және астында сыйлық қораптар" }: { label?: string }) {
  const tiers = [
    { top: 70, base: 196, half: 76, fill: "#4d8573" },
    { top: 140, base: 292, half: 112, fill: "#3f7465" },
    { top: 222, base: 392, half: 140, fill: "#2f5d50" },
  ];
  // Light strings draped across each tier.
  const strings = [
    { a: { x: 226, y: 168 }, c: { x: 290, y: 200 }, b: { x: 338, y: 160 } },
    { a: { x: 196, y: 262 }, c: { x: 280, y: 300 }, b: { x: 370, y: 252 } },
    { a: { x: 166, y: 360 }, c: { x: 270, y: 404 }, b: { x: 402, y: 350 } },
  ];
  let n = 0;
  const flakes = [
    [70, 90], [120, 220], [480, 70], [500, 230], [430, 150], [60, 330], [520, 340], [150, 40], [380, 40],
  ];
  return (
    <svg viewBox="0 0 560 520" className="block h-auto w-full" role="img" aria-label={label}>
      <rect width="560" height="520" rx="32" fill="var(--color-primary-soft)" />
      <circle cx="280" cy="250" r="190" fill="#fdf0d3" />
      {flakes.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 3 ? 3 : 4.5} fill="#fff" />
      ))}
      <ellipse cx="280" cy="470" rx="230" ry="38" fill="#fff" opacity=".85" />

      <rect x="266" y="386" width="28" height="40" rx="4" fill="#9a6a52" />
      {tiers.map((t) => (
        <path
          key={t.top}
          d={`M280 ${t.top} L${280 - t.half} ${t.base} L${280 + t.half} ${t.base} Z`}
          fill={t.fill}
          stroke={t.fill}
          strokeWidth="22"
          strokeLinejoin="round"
        />
      ))}

      {/* ornaments */}
      <circle cx="250" cy="226" r="11" fill="#f7c6d3" />
      <circle cx="318" cy="330" r="12" fill="#f6cf7a" />
      <circle cx="226" cy="322" r="10" fill="#cfc3f1" />
      <circle cx="300" cy="140" r="9" fill="#f6cf7a" />

      {strings.map(({ a, c, b }, s) => (
        <g key={s}>
          <path d={`M${a.x} ${a.y} Q${c.x} ${c.y} ${b.x} ${b.y}`} fill="none" stroke="#e9e1d6" strokeWidth="2" />
          {[0.12, 0.3, 0.5, 0.7, 0.88].map((tt) => {
            const p = quad(a, c, b, tt);
            return <Bulb key={tt} x={p.x} y={p.y - 4} i={n++} r={5} />;
          })}
        </g>
      ))}

      {/* star */}
      <path
        d="M280 30 l9.5 19.3 21.3 3.1-15.4 15 3.6 21.2L280 78.6l-19 10 3.6-21.2-15.4-15 21.3-3.1z"
        fill="#f6cf7a"
        stroke="#f6cf7a"
        strokeWidth="4"
        strokeLinejoin="round"
      />

      {/* gifts under the tree */}
      <GiftBox x={118} y={352} width={150} height={140} body="#e8789c" lid="#f19bb6" ribbon="#f6cf7a" />
      <GiftBox x={318} y={380} width={120} height={112} body="#b9a8ea" lid="#cfc3f1" ribbon="#ffffff" />
      <GiftBox x={246} y={418} width={84} height={80} body="#f6cf7a" lid="#f9dc9c" ribbon="#e8789c" />
    </svg>
  );
}

/** Days left until 1 January (Almaty time is close enough to local for a banner). */
export function daysToNewYear(now = new Date()): number | null {
  const ny = new Date(now.getFullYear() + 1, 0, 1);
  const days = Math.ceil((ny.getTime() - now.getTime()) / 86_400_000);
  return days > 0 && days <= 45 ? days : null;
}
