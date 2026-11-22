import { useState, type ReactNode } from 'react';

const read = (key: string, fallback: boolean) => {
  try {
    const v = localStorage.getItem(`pokeranch.acc.${key}`);
    return v === null ? fallback : v === '1';
  } catch {
    return fallback;
  }
};

/** A section that opens and closes (its state is remembered, so a long page stays short) */
export function Accordion({
  id,
  title,
  count,
  defaultOpen = false,
  className = '',
  children,
}: {
  id: string;
  title: ReactNode;
  /** Small text next to the title (« 3/12 ») */
  count?: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(() => read(id, defaultOpen));
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      localStorage.setItem(`pokeranch.acc.${id}`, next ? '1' : '0');
    } catch {
      /* private window: it simply starts closed again */
    }
  };
  return (
    <section className={`accordion ${open ? 'open' : ''} ${className}`}>
      <button className="acc-head" aria-expanded={open} onClick={toggle}>
        <span className="acc-title">{title}</span>
        {count !== undefined && <small className="acc-count">{count}</small>}
        <span className="acc-chevron" aria-hidden>
          ▾
        </span>
      </button>
      {open && <div className="acc-body">{children}</div>}
    </section>
  );
}
