const NAVY = "#1b1d22";
const IVORY = "#ffffff";

/** The imposter's mask. */
export function MaskArt() {
  return (
    <svg viewBox="0 0 110 80" className="h-full w-full" aria-hidden>
      <path d="M8 22c14-14 34-12 47 0 13-12 33-14 47 0 4 22-6 44-26 44-10 0-16-8-21-8s-11 8-21 8C14 66 4 44 8 22z" fill={NAVY} stroke={NAVY} strokeWidth="2" />
      <path d="M22 34c6-6 16-6 20 2-6 6-14 6-20-2zM68 36c4-8 14-8 20-2-6 8-14 8-20 2z" fill={IVORY} />
      <circle cx="33" cy="35" r="3" fill="#ff786e" />
      <circle cx="78" cy="35" r="3" fill="#ff786e" />
      <path d="M102 22c6 2 6 10 2 14" stroke="#9a8afb" strokeWidth="3" fill="none" strokeLinecap="round" />
      <text x="96" y="16" fontSize="16" fontWeight="900" fill="#9a8afb" fontFamily="Outfit Variable, sans-serif">?</text>
    </svg>
  );
}
