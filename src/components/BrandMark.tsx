import { useId } from "react";

/**
 * The OwnKeep mark (`brand/mark.svg`) as inline SVG, so it stays sharp at any size and in a printed
 * PDF. Decorative: pair it with the name in text.
 */
export function BrandMark({ className }: { className?: string }) {
  // Unique per instance: two marks on one page must not share a gradient id.
  const gradient = `${useId()}-warm`;
  return (
    <svg aria-hidden className={className} viewBox="0 0 100 100">
      <defs>
        <linearGradient id={gradient} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#FFC25B" />
          <stop offset="0.5" stopColor="#FF8A4B" />
          <stop offset="1" stopColor="#FF5B6C" />
        </linearGradient>
      </defs>
      <path
        d="M79.49 29.35 A36 36 0 1 1 20.51 29.35"
        fill="none"
        stroke={`url(#${gradient})`}
        strokeLinecap="round"
        strokeWidth="13"
      />
      <path
        d="M34.79 17.37 A36 36 0 0 1 65.21 17.37"
        fill="none"
        stroke="#5B6CFF"
        strokeLinecap="round"
        strokeWidth="13"
      />
      <circle cx="50" cy="50" fill="#FFC25B" r="11" />
    </svg>
  );
}
