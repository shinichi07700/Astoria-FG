import { TAGLINE_D, WORDMARK_D } from "./logoPaths";

const MARK: [string, string][] = [
  ["420,0 315,185 525,185", "#F4D5D6"],
  ["315,185 210,370 420,370", "#E57F7F"],
  ["315,185 525,185 420,370", "#ECAAAA"],
  ["525,185 420,370 630,370", "#E57F7F"],
  ["210,370 105,555 315,555", "#DF3630"],
  ["210,370 420,370 315,555", "#E05756"],
  ["420,370 630,370 525,555", "#E05756"],
  ["630,370 525,555 735,555", "#DF3630"],
  ["105,555 0,740 210,740", "#6B171A"],
  ["105,555 315,555 210,740", "#A52824"],
  ["525,555 735,555 630,740", "#A52824"],
  ["735,555 630,740 840,740", "#6B171A"],
  ["420,555 315,740 525,740", "#6B171A"],
];

function Mark() {
  return (
    <>
      {MARK.map(([points, fill]) => (
        <polygon key={points} points={points} fill={fill} stroke={fill} strokeWidth={2} />
      ))}
    </>
  );
}

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 840 740" role="img" aria-label="PT. Astoria Prima">
      <Mark />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 3291 742"
      role="img"
      aria-label="PT. Astoria Prima - Cosmetics Manufacture"
    >
      <Mark />
      <path d={WORDMARK_D} fill="#6B1819" />
      <rect x={956} y={512} width={2335} height={14} fill="#6B1819" />
      <path d={TAGLINE_D} fill="#6B1819" />
    </svg>
  );
}