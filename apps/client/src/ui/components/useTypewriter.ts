import { useEffect, useState } from 'react';

/** Types the text one letter at a time; a click finishes it first, then moves on */
export function useTypewriter(text: string) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    setShown(0);
    const id = window.setInterval(() => setShown((n) => (n >= text.length ? n : n + 1)), 24);
    return () => window.clearInterval(id);
  }, [text]);
  return { out: text.slice(0, shown), done: shown >= text.length, finish: () => setShown(text.length) };
}
