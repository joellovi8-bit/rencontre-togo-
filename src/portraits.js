// Portraits dessinés pour la page d'accueil : aucun vrai visage n'est utilisé.
import { html } from './html.js';

const INK = '#1c1418';

const backHair = {
  afro: html`<circle cx="150" cy="128" r="98" fill="${INK}"/>`,
  braids: html`<path d="M78 130C70 40 230 40 222 130L238 318H62Z" fill="${INK}"/><path d="M82 150L76 315M98 150L92 315M202 150L208 315M218 150L224 315" stroke="#49343a" stroke-width="3"/>`,
};
const frontHair = {
  afro: () => html`<path d="M90 150C92 100 118 92 150 92S208 100 210 150C222 80 190 58 150 58S78 80 90 150Z" fill="${INK}"/>`,
  braids: () => html`<path d="M90 152C94 108 130 100 150 82C170 100 206 108 210 152C222 74 185 60 150 60S78 74 90 152Z" fill="${INK}"/>`,
  fade: () => html`<path d="M91 148C86 78 118 68 150 68S214 78 209 148C206 112 190 102 150 102S94 112 91 148Z" fill="${INK}"/>`,
  wrap: (id, accent) => html`<path d="M86 138C62 62 100 22 152 20C208 18 238 66 214 138C190 98 112 96 86 138Z" fill="url(#${id})"/><path d="M128 40C88 -8 148 -12 154 26C166 -14 224 0 180 42Z" fill="${accent}"/><path d="M86 138C112 96 190 98 214 138L211 120C188 84 112 82 88 120Z" fill="${accent}"/>`,
};

export const portrait = ({ id, skin, shade, hair, cloth, accent, beard }) => html`
<svg class="portrait" viewBox="0 -12 300 392" aria-hidden="true"><defs><pattern id="${id}" width="36" height="36" patternUnits="userSpaceOnUse"><rect width="36" height="36" fill="${cloth}"/><circle cx="18" cy="18" r="11" fill="${accent}"/><circle cx="18" cy="18" r="5" fill="${cloth}"/><path d="M0 -6L6 0L0 6L-6 0ZM36 -6L42 0L36 6L30 0ZM0 30L6 36L0 42L-6 36ZM36 30L42 36L36 42L30 36Z" fill="#fff"/></pattern></defs>
${backHair[hair]}<path d="M8 382C10 302 78 282 124 272H176C222 282 290 302 292 382Z" fill="url(#${id})"/><path d="M122 205H178V270C178 306 122 306 122 270Z" fill="${shade}"/>
<ellipse cx="91" cy="168" rx="10" ry="16" fill="${shade}"/><ellipse cx="209" cy="168" rx="10" ry="16" fill="${shade}"/>
<path d="M92 140C92 84 208 84 208 140V172C208 214 178 242 150 242S92 214 92 172Z" fill="${skin}"/>
${beard && html`<path d="M92 168C98 190 112 196 126 194C140 186 160 186 174 194C188 196 202 190 208 168V176C208 218 178 248 150 248S92 218 92 176Z" fill="${INK}"/>`}
${frontHair[hair](id, accent)}<path d="M112 146Q124 138 136 145M164 145Q176 138 188 146" fill="none" stroke="${INK}" stroke-linecap="round" stroke-width="4"/>
<ellipse cx="125" cy="163" rx="11" ry="7" fill="#fff"/><ellipse cx="175" cy="163" rx="11" ry="7" fill="#fff"/><circle cx="126" cy="163" r="6" fill="${INK}"/><circle cx="176" cy="163" r="6" fill="${INK}"/>
<path d="M142 188Q150 195 158 188" fill="none" stroke="${shade}" stroke-width="5" stroke-linecap="round"/><path d="M128 206Q150 214 172 206Q150 232 128 206Z" fill="#fff" stroke="#8d3436" stroke-width="4" stroke-linejoin="round"/>
${hair !== 'fade' && html`<circle cx="89" cy="194" r="7" fill="#ffc83d"/><circle cx="211" cy="194" r="7" fill="#ffc83d"/>`}</svg>`;

export const LOOKS = {
  akouvi: { id: 'pa', skin: '#7b4930', shade: '#5f3623', hair: 'braids', cloth: '#1746ff', accent: '#ff9db0' },
  kodjo: { id: 'pk', skin: '#6f4029', shade: '#54301f', hair: 'fade', cloth: '#1d1a4b', accent: '#ff8a3c', beard: true },
  essi: { id: 'pe', skin: '#a56a45', shade: '#835135', hair: 'afro', cloth: '#16a37b', accent: '#ffe08a' },
  afi: { id: 'pf', skin: '#8d5638', shade: '#70412a', hair: 'wrap', cloth: '#e6322e', accent: '#ffc531' },
};
