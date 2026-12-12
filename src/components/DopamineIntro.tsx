import { useEffect, useState } from "react";

/**
 * Splash intro (~3.2s), "constructor" concept: a rose block, a lavender half-disc and a
 * gold ribbon fly in from three sides, snap together into one D, the half-disc turns rose,
 * a gift bow pops on top, then the splash fades to the site.
 * Click / tap / any key skips it; skipped entirely for prefers-reduced-motion.
 */

const TOTAL_MS = 3200;

export default function DopamineIntro() {
  const [visible, setVisible] = useState(() => {
    if (typeof window === "undefined") return false;
    return !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    if (!visible) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const done = () => setVisible(false);
    const t = window.setTimeout(done, TOTAL_MS);
    window.addEventListener("keydown", done);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", done);
      document.body.style.overflow = prevOverflow;
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="dp-intro" onClick={() => setVisible(false)} role="presentation" aria-hidden="true">
      <style>{CSS}</style>
      <svg viewBox="0 0 200 200" className="dp-svg">
        <g className="dp-merged">
          <path className="dp-shadow" d="M68 62 H100 A44 44 0 0 1 100 150 H68 Z" />
          <g className="dp-blk dp-a">
            <rect x="62" y="56" width="36" height="88" rx="8" fill="#e8789c" />
          </g>
          <g className="dp-blk dp-b">
            <path className="dp-half" d="M94 56 A44 44 0 0 1 94 144 Z" />
          </g>
          <g className="dp-blk dp-c">
            <rect x="58" y="93" width="84" height="14" rx="4" fill="#f6cf7a" />
          </g>
        </g>
        <g className="dp-bow">
          <path
            d="M98 56 C84 36 70 52 98 56 Z M98 56 C112 36 126 52 98 56 Z"
            fill="#f6cf7a"
            stroke="#f6cf7a"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <circle cx="98" cy="56" r="6" fill="#e0b257" />
        </g>
      </svg>
    </div>
  );
}

const CSS = `
.dp-intro {
  position: fixed; inset: 0; z-index: 1000;
  display: flex; align-items: center; justify-content: center;
  background: var(--color-bg);
  cursor: pointer;
  animation: dp-fade-out .4s ease-in 2.75s both;
}
.dp-svg { width: clamp(170px, 42vw, 260px); height: auto; overflow: visible; }
.dp-svg * { transform-box: view-box; }

.dp-blk { transform-origin: 100px 100px; }
.dp-a { animation: dp-in-left  .7s cubic-bezier(.34,1.56,.64,1) .1s  both; }
.dp-b { animation: dp-in-right .7s cubic-bezier(.34,1.56,.64,1) .3s  both; }
.dp-c { animation: dp-in-top   .7s cubic-bezier(.34,1.56,.64,1) .55s both; }

.dp-half { fill: #b9a8ea; animation: dp-merge .35s ease 1.25s forwards; }
.dp-shadow { fill: #c95c82; opacity: 0; animation: dp-appear .3s ease 1.3s forwards; }
.dp-merged { transform-origin: 100px 150px; animation: dp-squish .45s ease-out 1.2s; }
.dp-bow { transform-origin: 98px 56px; transform: scale(0); animation: dp-pop .5s cubic-bezier(.34,1.56,.64,1) 1.5s forwards; }

@keyframes dp-in-left  { from { transform: translateX(-60vw) rotate(-25deg); } to { transform: none; } }
@keyframes dp-in-right { from { transform: translateX(60vw) rotate(30deg); } to { transform: none; } }
@keyframes dp-in-top   { from { transform: translateY(-60vh) rotate(-20deg); } to { transform: none; } }
@keyframes dp-merge  { to { fill: #e8789c; } }
@keyframes dp-appear { to { opacity: 1; } }
@keyframes dp-squish {
  0%, 100% { transform: none; }
  35% { transform: scale(1.06, .92); }
  70% { transform: scale(.97, 1.04); }
}
@keyframes dp-pop { from { transform: scale(0); } to { transform: scale(1); } }
@keyframes dp-fade-out { to { opacity: 0; visibility: hidden; } }
`;
