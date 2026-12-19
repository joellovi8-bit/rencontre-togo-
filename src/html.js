const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

class Safe {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}

const render = (v) => {
  if (v === null || v === undefined || v === false || v === true) return '';
  if (Array.isArray(v)) return v.map(render).join('');
  return v instanceof Safe ? v.s : String(v).replace(/[&<>"']/g, (c) => ESC[c]);
};

/** Gabarit HTML : toute valeur insérée est échappée automatiquement. */
export const html = (strings, ...values) =>
  new Safe(strings.reduce((out, s, i) => out + render(values[i - 1]) + s));
