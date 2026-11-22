/** The Raid den: a ring of red crystal slabs around a dark hole, with a pink glow (drawn, no game sprite) */
export function RaidDen({ size = 32 }: { size?: number }) {
  // Hexagonal slabs around the hole, back to front: [cx, cy]
  const slabs: [number, number][] = [
    [20, 17],
    [32, 14],
    [44, 17],
    [52, 27],
    [46, 38],
    [32, 42],
    [18, 38],
    [12, 27],
  ];
  const hex = (cx: number, cy: number, r: number) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i + Math.PI / 6;
      return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * 0.62 * Math.sin(a)).toFixed(1)}`;
    }).join(' ');
  return (
    <svg width={size} height={size} viewBox="0 0 64 56" aria-hidden focusable="false">
      <defs>
        <radialGradient id="rd-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#fb7185" stopOpacity="0.7" />
          <stop offset="1" stopColor="#fb7185" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="rd-top" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fda4af" />
          <stop offset="1" stopColor="#e11d48" />
        </linearGradient>
      </defs>
      <ellipse cx="32" cy="29" rx="31" ry="25" fill="url(#rd-glow)" />
      {slabs.map(([x, y], i) => (
        <g key={i}>
          <polygon points={hex(x, y + 4, 9)} fill="#9f1239" />
          <polygon points={hex(x, y, 9)} fill="url(#rd-top)" stroke="#be123c" strokeWidth="1" />
        </g>
      ))}
      <ellipse cx="32" cy="29" rx="9" ry="6" fill="#1a0510" stroke="#fb7185" strokeWidth="1.2" />
      <ellipse cx="32" cy="30" rx="5" ry="3" fill="#000" />
    </svg>
  );
}
