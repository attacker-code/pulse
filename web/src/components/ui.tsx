import React from "react";

export function Logo({ size = "md" }: { size?: "sm" | "md" }) {
  const s = size === "sm" ? "text-[15px]" : "text-[17px]";
  return (
    <div className="flex items-center gap-2 select-none">
      <span className="relative flex h-6 w-6 items-center justify-center">
        <span className="absolute inset-0 rounded-full bg-lime/15" />
        <span className="h-2 w-2 rounded-full bg-lime live-dot" />
      </span>
      <span className={`${s} font-semibold tracking-[0.18em]`}>PULSE</span>
    </div>
  );
}

export function Pill({
  children,
  tone = "default",
  className = "",
}: {
  children: React.ReactNode;
  tone?: "default" | "lime" | "yes" | "no" | "dim";
  className?: string;
}) {
  const tones: Record<string, string> = {
    default: "border-line2 text-mute",
    lime: "border-lime/30 text-lime bg-lime/5",
    yes: "border-yes/30 text-yes bg-yes/5",
    no: "border-no/30 text-no bg-no/5",
    dim: "border-line text-dim",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] ${tones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-[0.16em] text-dim">{label}</div>
      <div className="num mt-1 text-lg text-white">{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-dim">{hint}</div>}
    </div>
  );
}

export function ProbBar({ p }: { p: number }) {
  const yes = Math.max(0.02, Math.min(0.98, p));
  return (
    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-line">
      <div className="h-full bg-yes transition-[width] duration-700" style={{ width: `${yes * 100}%` }} />
      <div className="h-full bg-no transition-[width] duration-700" style={{ width: `${(1 - yes) * 100}%` }} />
    </div>
  );
}

export function Sparkline({
  points,
  height = 46,
  color = "#4ade80",
}: {
  points: { t: number; p: number }[];
  height?: number;
  color?: string;
}) {
  if (!points || points.length < 2) {
    return <div className="h-[46px] rounded-md bg-panel2/60" />;
  }
  const w = 240;
  const h = height;
  const min = Math.min(...points.map((x) => x.p), 0.5);
  const max = Math.max(...points.map((x) => x.p), 0.5);
  const span = Math.max(0.04, max - min);
  const xs = points.map((_, i) => (i / (points.length - 1)) * w);
  const ys = points.map((p) => h - 4 - ((p.p - min) / span) * (h - 8));
  const d = xs.map((x, i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)},${ys[i].toFixed(1)}`).join(" ");
  const area = `${d} L${w},${h} L0,${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#sg)" />
      <path d={d} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-panel2 ${className}`} />;
}

export function Toast({ msg, tone = "default" }: { msg: string; tone?: "default" | "error" }) {
  return (
    <div
      className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-xl border px-4 py-2.5 text-sm shadow-2xl backdrop-blur ${
        tone === "error" ? "border-no/40 bg-no/10 text-no" : "border-line2 bg-panel/95 text-white"
      }`}
    >
      {msg}
    </div>
  );
}
