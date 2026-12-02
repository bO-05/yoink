import { useId, memo } from "react";
import type { WrapStyle } from "../shared/types.ts";
import { PAPER_COLORS, RIBBON_COLORS } from "../shared/rules.ts";

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255,
    g = (n >> 8) & 255,
    b = n & 255;
  if (amt >= 0) {
    r = Math.round(r + (255 - r) * amt);
    g = Math.round(g + (255 - g) * amt);
    b = Math.round(b + (255 - b) * amt);
  } else {
    r = Math.round(r * (1 + amt));
    g = Math.round(g * (1 + amt));
    b = Math.round(b * (1 + amt));
  }
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function Pattern({ id, wrap }: { id: string; wrap: WrapStyle }) {
  const base = wrap.pattern === "kraft" ? "#c8996a" : PAPER_COLORS[wrap.paper] ?? PAPER_COLORS[0];
  const light = shade(base, base === "#f4ede1" ? -0.12 : 0.35);
  const dark = shade(base, -0.25);
  const gold = "#ffd166";
  switch (wrap.pattern) {
    case "stripes":
      return (
        <pattern id={id} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="14" height="14" fill={base} />
          <rect width="5" height="14" fill={light} />
        </pattern>
      );
    case "dots":
      return (
        <pattern id={id} width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill={base} />
          <circle cx="4" cy="4" r="2.6" fill={light} />
          <circle cx="12" cy="12" r="2.6" fill={light} />
        </pattern>
      );
    case "plaid":
      return (
        <pattern id={id} width="24" height="24" patternUnits="userSpaceOnUse">
          <rect width="24" height="24" fill={base} />
          <rect y="8" width="24" height="7" fill={dark} opacity="0.55" />
          <rect x="8" width="7" height="24" fill={dark} opacity="0.45" />
          <rect y="19" width="24" height="1.6" fill={light} opacity="0.8" />
          <rect x="19" width="1.6" height="24" fill={light} opacity="0.8" />
        </pattern>
      );
    case "stars":
      return (
        <pattern id={id} width="22" height="22" patternUnits="userSpaceOnUse">
          <rect width="22" height="22" fill={base} />
          <path d="M6 2l1.2 2.6 2.8.3-2.1 1.9.6 2.8L6 8.2 3.5 9.6l.6-2.8L2 4.9l2.8-.3z" fill={gold} />
          <path d="M17 12l.9 1.9 2 .2-1.5 1.4.4 2-1.8-1-1.8 1 .4-2-1.5-1.4 2-.2z" fill={light} />
        </pattern>
      );
    case "candy":
      return (
        <pattern id={id} width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <rect width="18" height="18" fill="#fffaf0" />
          <rect width="6" height="18" fill={base === "#f4ede1" ? "#e63946" : base} />
          <rect x="9" width="2" height="18" fill={base === "#f4ede1" ? "#1f8a5b" : dark} opacity="0.8" />
        </pattern>
      );
    case "zigzag":
      return (
        <pattern id={id} width="20" height="12" patternUnits="userSpaceOnUse">
          <rect width="20" height="12" fill={base} />
          <path d="M0 9 L5 3 L10 9 L15 3 L20 9" stroke={light} strokeWidth="2.6" fill="none" />
        </pattern>
      );
    case "snow":
      return (
        <pattern id={id} width="26" height="26" patternUnits="userSpaceOnUse">
          <rect width="26" height="26" fill={base} />
          <g stroke={light} strokeWidth="1.4" strokeLinecap="round" transform="translate(7 7)">
            <path d="M0 -4.5V4.5M-3.9 -2.25L3.9 2.25M-3.9 2.25L3.9 -2.25" />
          </g>
          <circle cx="20" cy="19" r="1.6" fill={light} />
          <circle cx="17" cy="4" r="1" fill={light} opacity="0.7" />
        </pattern>
      );
    case "kraft":
    default:
      return (
        <pattern id={id} width="20" height="20" patternUnits="userSpaceOnUse">
          <rect width="20" height="20" fill={base} />
          <circle cx="3" cy="5" r="0.7" fill="#a87a4f" />
          <circle cx="13" cy="2" r="0.6" fill="#a87a4f" />
          <circle cx="9" cy="14" r="0.8" fill="#a87a4f" />
          <circle cx="17" cy="11" r="0.5" fill="#e0b98c" />
          <circle cx="5" cy="17" r="0.6" fill="#e0b98c" />
        </pattern>
      );
  }
}

export interface GiftBoxProps {
  wrap: WrapStyle;
  size?: number;
  /** 0..1 lid lift for the unwrap animation */
  lid?: number;
  className?: string;
  label?: string;
  /** Hide bow (e.g. for flat icons) */
  bow?: boolean;
}

/** A wrapped present drawn in SVG: patterned paper, lid, ribbon and a bow. */
export const GiftBox = memo(function GiftBox({ wrap, size = 120, lid = 0, className, label, bow = true }: GiftBoxProps) {
  const uid = useId().replace(/:/g, "");
  const pid = `p${uid}`;
  const ribbon = RIBBON_COLORS[wrap.ribbon] ?? RIBBON_COLORS[0];
  const ribbonDark = shade(ribbon, -0.22);
  const lift = -lid * 30;
  const tilt = lid * -14;
  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={size}
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <Pattern id={pid} wrap={wrap} />
        <linearGradient id={`s${uid}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.18" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.22" />
        </linearGradient>
        <linearGradient id={`v${uid}`} x1="0" x2="1">
          <stop offset="0" stopColor="#000" stopOpacity="0.18" />
          <stop offset="0.25" stopColor="#000" stopOpacity="0" />
          <stop offset="0.8" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      {/* shadow */}
      <ellipse cx="60" cy="112" rx={40 - lid * 4} ry="5" fill="#000" opacity="0.28" />
      {/* box body */}
      <g>
        <rect x="18" y="46" width="84" height="64" rx="6" fill={`url(#${pid})`} />
        <rect x="18" y="46" width="84" height="64" rx="6" fill={`url(#s${uid})`} />
        <rect x="18" y="46" width="84" height="64" rx="6" fill={`url(#v${uid})`} />
        <rect x="53" y="46" width="14" height="64" fill={ribbon} />
        <rect x="53" y="46" width="3" height="64" fill="#fff" opacity="0.25" />
        <rect x="64" y="46" width="3" height="64" fill={ribbonDark} opacity="0.6" />
        <rect x="18" y="46" width="84" height="6" fill="#000" opacity="0.18" />
      </g>
      {/* lid */}
      <g style={{ transition: "transform 0.4s cubic-bezier(.2,1.4,.4,1)" }} transform={`translate(0 ${lift}) rotate(${tilt} 60 40)`}>
        <rect x="12" y="32" width="96" height="20" rx="5" fill={`url(#${pid})`} />
        <rect x="12" y="32" width="96" height="20" rx="5" fill={`url(#s${uid})`} />
        <rect x="12" y="46" width="96" height="6" rx="3" fill="#000" opacity="0.16" />
        <rect x="52" y="32" width="16" height="20" fill={ribbon} />
        <rect x="52" y="32" width="3" height="20" fill="#fff" opacity="0.3" />
        {bow && (
          <g>
            <path d="M60 33 C 44 12, 26 18, 34 31 C 38 37, 52 35, 60 33 Z" fill={ribbon} />
            <path d="M60 33 C 76 12, 94 18, 86 31 C 82 37, 68 35, 60 33 Z" fill={ribbon} />
            <path d="M60 33 C 48 20, 36 22, 39 29" stroke={ribbonDark} strokeWidth="2" fill="none" opacity="0.6" />
            <path d="M60 33 C 72 20, 84 22, 81 29" stroke={ribbonDark} strokeWidth="2" fill="none" opacity="0.6" />
            <path d="M57 34 L48 46 L53 45 L55 49 Z" fill={ribbonDark} />
            <path d="M63 34 L72 46 L67 45 L65 49 Z" fill={ribbonDark} />
            <ellipse cx="60" cy="33" rx="6.5" ry="5.5" fill={ribbon} />
            <ellipse cx="58" cy="31.5" rx="2.5" ry="1.6" fill="#fff" opacity="0.45" />
          </g>
        )}
      </g>
    </svg>
  );
});
