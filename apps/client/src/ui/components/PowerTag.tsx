/** A small gold chip with a lightning bolt, for a power value (drawn here, no emoji: it lines up on every system) */
export function PowerTag({ value, label, title }: { value: number; label?: string; title?: string }) {
  return (
    <span className="power-tag" title={title ?? 'Puissance'}>
      <svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true">
        <defs>
          <linearGradient id="pw-g" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fde68a" />
            <stop offset="1" stopColor="#f59e0b" />
          </linearGradient>
        </defs>
        <path
          d="M7.4 0 .8 8h4.1L3.9 14l7.3-8.6H7L7.4 0z"
          fill="url(#pw-g)"
          stroke="#92400e"
          strokeWidth=".6"
          strokeLinejoin="round"
        />
      </svg>
      {label && <span className="power-tag-label">{label}</span>}
      <b>{value.toLocaleString('fr-FR')}</b>
    </span>
  );
}

/** The average power of the opponents of a fight (lightning and number): a hint of how strong they are */
export function EnemyPower({ value }: { value: number }) {
  return (
    <span className="enemy-power">
      <PowerTag
        value={value}
        title="Puissance moyenne des adversaires (stats × bonus) : un simple repère, les types et les talents comptent aussi"
      />
    </span>
  );
}
