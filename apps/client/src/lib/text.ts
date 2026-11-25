/** Lower case without accents, so that « Pikachu », « pikachü » and « PIKACHU » are the same search (« Évoli » is found with « evoli ») */
export const plain = (t: string) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').toLowerCase().trim();
