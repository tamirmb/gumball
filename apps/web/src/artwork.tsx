// The token and line icons of the design system. The originals are drawn in design/navy.js.
import type { ReactNode } from "react";

const LINES = {
  copy: <><rect x="9" y="9" width="11" height="11" /><path d="M5 15H3V3h12v2" /></>,
  check: <path d="M4 12.5l5.5 5.5L20 6.5" />,
  warning: <><path d="M12 3.5L22 20.5H2z" /><path d="M12 10v4.5M12 17.4v.1" /></>,
  hidden: <><rect x="4" y="11" width="16" height="10" /><path d="M7.5 11V7.5a4.5 4.5 0 0 1 9 0V11" /></>,
  device: <><rect x="4.5" y="4" width="15" height="11" /><path d="M2 19.5h20" /></>,
  download: <path d="M12 3v12M7 10.5l5 5 5-5M4 20.5h16" />,
  invite: <><rect x="2.5" y="5" width="19" height="14" /><path d="M3.5 6l8.5 7.5L20.5 6" /></>,
  close: <path d="M5 5l14 14M19 5L5 19" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof LINES;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="square"
      strokeLinejoin="miter"
      style={{ flex: "none" }}
    >
      {LINES[name]}
    </svg>
  );
}

/** Without a rank this is the logo. First place is solid, second has two rings, third has one. */
export function Token({ rank, size = 24 }: { rank?: 1 | 2 | 3; size?: number }) {
  const isSolid = rank === undefined || rank === 1;
  const ink = isSolid ? "var(--paper)" : "currentColor";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      style={{ display: "block", flex: "none" }}
      {...(rank ? { role: "img", "aria-label": `Rank ${rank}` } : { "aria-hidden": true })}
    >
      <circle cx="24" cy="24" r="22.5" fill={isSolid ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2.5" />
      {rank === 2 && <circle cx="24" cy="24" r="17.5" fill="none" stroke="currentColor" strokeWidth="2" />}
      {rank ? (
        <text x="24" y="32.5" textAnchor="middle" fontSize="25" fontWeight="600" fill={ink}>{rank}</text>
      ) : (
        <path d="M22.5 12v18q0 5 6.5 5M15.5 20h14" fill="none" stroke={ink} strokeWidth="5" />
      )}
    </svg>
  );
}
