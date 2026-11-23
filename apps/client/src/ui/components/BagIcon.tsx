/** The Bag: a small backpack (drawn, no game sprite) */
export function BagIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden focusable="false">
      <path d="M11 8a5 5 0 0 1 10 0v2h-2.5V8a2.5 2.5 0 0 0-5 0v2H11z" fill="#94a3b8" />
      <rect x="5" y="10" width="22" height="19" rx="6" fill="#dc2626" stroke="#7f1d1d" strokeWidth="1.5" />
      <rect x="9" y="17" width="14" height="8" rx="3" fill="#b91c1c" stroke="#7f1d1d" strokeWidth="1.2" />
      <rect x="14.5" y="19.5" width="3" height="3" rx="1" fill="#fde047" />
      <path d="M8 13.5h16" stroke="#fca5a5" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
