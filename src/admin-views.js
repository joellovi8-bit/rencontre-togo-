import { INTENTS, PLANS, QUESTIONS, REPORT_REASONS } from './config.js';
import { html } from './html.js';
import { ageOf } from './util.js';
import { avatar, day, facts, time } from './views.js';

const num = (v) => v.toLocaleString('fr-FR');
const money = (v) => `${num(v)} F`;
const show = (s, v) => (s.money ? money(v) : num(v));
const plural = (n, one, many = `${one}s`) => `${num(n)} ${n > 1 ? many : one}`;
const shortDay = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'Africa/Lome' });
const badge = (kind, text) => html`<span class="badge ${kind}">${text}</span>`;
const hidden = (url) => html`<input type="hidden" name="retour" value="${url}">`;

const head = (title, sub, side) => html`<div class="a-head"><div><h1>${title}</h1>${sub && html`<p>${sub}</p>`}</div>${side}</div>`;
const tabs = (items) => html`<nav class="a-tabs" aria-label="Filtres">${items.map(([href, label, on]) => html`<a href="${href}" ${on && html`aria-current="true"`}>${label}</a>`)}</nav>`;
const nothing = (title, text) => html`<div class="a-empty"><h2>${title}</h2><p>${text}</p></div>`;

const statusBadge = (u) => (u.status === 'suspended' ? badge('bad', 'Suspendu')
  : u.phone_verified_at ? badge('good', 'Actif') : badge('wait', 'Numéro non vérifié'));
const statusForm = (userId, status, url, name) => html`<form method="post" action="/admin/membres/${userId}/statut"
  ${status === 'active' && html`data-confirm="Suspendre ${name} ? Son profil disparaît et son compte est déconnecté."`}>${hidden(url)}
  ${status === 'active' ? html`<button class="a-btn danger" name="status" value="suspended">Suspendre</button>`
    : html`<button class="a-btn" name="status" value="active">Réactiver</button>`}</form>`;

// ---------- Accueil ----------
function change({ total, previous }) {
  if (!previous) return html`<span class="delta">${total ? 'Rien la période d’avant' : 'Pas encore de données'}</span>`;
  const p = Math.round(((total - previous) / previous) * 100);
  return html`<span class="delta ${p > 0 ? 'up' : p < 0 ? 'down' : ''}">${p > 0 ? '↗' : p < 0 ? '↘' : '→'} ${num(Math.abs(p))} % <i>par rapport à avant</i></span>`;
}

/** Graduations rondes : 0, 5, 10, 15… */
function ticks(max) {
  const raw = Math.max(1, max / 4);
  const ten = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * ten).find((s) => s >= raw);
  return Array.from({ length: Math.max(1, Math.ceil(max / step)) + 1 }, (_, i) => i * step);
}
const linePath = (points, top) => points.map((p, i) => `${i ? 'L' : 'M'}${((i / (points.length - 1)) * 100).toFixed(2)} ${(100 - (p.n / top) * 100).toFixed(2)}`).join('');

const spark = (s) => html`<svg class="spark" viewBox="0 -4 100 108" preserveAspectRatio="none" aria-hidden="true"><path d="${linePath(s.points, Math.max(1, ...s.points.map((p) => p.n)))}"/></svg>`;

function chart(s) {
  const scale = ticks(Math.max(...s.points.map((p) => p.n)));
  const top = scale.at(-1);
  const line = linePath(s.points, top);
  const last = s.points.length - 1;
  const marks = [0, 1, 2, 3, 4].map((i) => Math.round((i * last) / 4)).filter((v, i, a) => a.indexOf(v) === i);
  return html`<figure class="chart" data-points="${JSON.stringify(s.points.map((p) => [shortDay(p.at), show(s, p.n), 100 - (p.n / top) * 100]))}">
    <div class="y" aria-hidden="true">${scale.toReversed().map((v) => html`<span>${show(s, v)}</span>`)}</div>
    <div class="plot" tabindex="0" role="img" aria-label="${s.label} par jour. Total : ${show(s, s.total)}. Flèches gauche et droite pour lire chaque jour.">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        ${scale.map((v) => html`<path class="grid" d="M0 ${100 - (v / top) * 100}H100"/>`)}
        <path class="area" d="${line}L100 100L0 100Z"/><path class="line" d="${line}"/></svg>
      <span class="cross" hidden></span><span class="point" hidden></span><output class="tip" hidden></output>
    </div>
    <div class="x" aria-hidden="true">${marks.map((i) => html`<span>${shortDay(s.points[i].at)}</span>`)}</div>
  </figure>
  <details class="a-table"><summary>Voir les chiffres jour par jour</summary><div class="scroll"><table><thead><tr><th>Jour</th><th class="r">${s.label}</th></tr></thead>
    <tbody>${s.points.toReversed().map((p) => html`<tr><td>${shortDay(p.at)}</td><td class="r">${show(s, p.n)}</td></tr>`)}</tbody></table></div></details>`;
}

const bars = (rows, total, name = (l) => l) => {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return html`<ul class="bars">${rows.map((r) => html`<li><span>${name(r.label)}</span><b>${num(r.n)} <i>${Math.round((r.n / total) * 100)} %</i></b>
    <svg width="100%" height="8" aria-hidden="true"><rect class="track" width="100%" height="8" rx="4"/><rect class="fill" width="${Math.max(2, (r.n / max) * 100)}%" height="8" rx="4"/></svg></li>`)}</ul>`;
};

export const home = ({ days, measure, all, now, waiting, cities, genders, latest }) => {
  const url = (d, m) => `/admin?jours=${d}&mesure=${m}`;
  const current = all.find((s) => s.key === measure);
  return html`
${head('Accueil', null, tabs([7, 30, 90].map((d) => [url(d, measure), `${d} jours`, d === days])))}
<section class="todo">
  <a class="${waiting.photos ? 'on' : ''}" href="/admin/photos"><b>${waiting.photos ? plural(waiting.photos, 'photo') : 'Aucune photo'}</b><span>à vérifier</span></a>
  <a class="${waiting.reports ? 'on' : ''}" href="/admin/signalements"><b>${waiting.reports ? plural(waiting.reports, 'signalement') : 'Aucun signalement'}</b><span>à traiter</span></a>
</section>
<section class="panel main-chart">
  <div class="tiles">${all.map((s) => html`<a href="${url(days, s.key)}" ${s.key === measure && html`aria-current="true"`}>
    <span class="t">${s.label}</span><b>${show(s, s.total)}</b>${change(s)}${spark(s)}</a>`)}</div>
  <h2>${current.label} par jour</h2>
  ${chart(current)}
</section>
<section class="panel"><h2>En ce moment</h2><dl class="now">${now.map(([label, v, href]) => html`<div><dt>${href ? html`<a href="${href}">${label}</a>` : label}</dt><dd>${num(v)}</dd></div>`)}</dl></section>
<div class="cols">
  <section class="panel"><h2>Derniers inscrits</h2>
    ${latest.length ? html`<ul class="people">${latest.map((u) => html`<li><a href="/admin/membres/${u.id}">${avatar(u)}<span><b>${u.name}</b><small>${ageOf(u.birthdate)} ans, ${u.city}</small></span></a>${statusBadge(u)}</li>`)}</ul>
    <a href="/admin/membres">Voir tous les membres</a>` : html`<p class="muted">Personne pour le moment.</p>`}</section>
  <div>
    <section class="panel"><h2>Villes</h2>${cities.length ? bars(cities, now[0][1]) : html`<p class="muted">Pas encore de données.</p>`}</section>
    <section class="panel"><h2>Femmes et hommes</h2>${genders.length ? bars(genders, now[0][1], (g) => (g === 'femme' ? 'Femmes' : 'Hommes')) : html`<p class="muted">Pas encore de données.</p>`}</section>
  </div>
</div>`;
};

// ---------- Membres ----------
const pages = (pager, url) => pager.pages > 1 && html`<nav class="pager" aria-label="Pages">
  ${pager.current > 1 ? html`<a class="a-btn" href="${url(pager.current - 1)}">Précédent</a>` : html`<span></span>`}
  <span>Page ${pager.current} sur ${pager.pages}</span>
  ${pager.current < pager.pages ? html`<a class="a-btn" href="${url(pager.current + 1)}">Suivant</a>` : html`<span></span>`}</nav>`;

export const members = ({ members: list, total, pager, filter, q }) => {
  const url = (f, p = 1) => `/admin/membres?${new URLSearchParams({ filtre: f, ...(q && { q }), ...(p > 1 && { page: p }) })}`;
  return html`
${head('Membres', `${plural(total, 'membre')}${q ? ` pour « ${q} »` : ''}`)}
<section class="panel flush">
  ${tabs([['tous', 'Tous'], ['premium', 'Premium'], ['verifier', 'Numéro non vérifié'], ['signales', 'Signalés'], ['suspendus', 'Suspendus']].map(([f, l]) => [url(f), l, f === filter]))}
  <form class="find" method="get" action="/admin/membres"><input type="hidden" name="filtre" value="${filter}">
    <label class="sr" for="find">Rechercher un membre</label><input id="find" type="search" name="q" value="${q}" maxlength="60" placeholder="Nom, ville ou numéro"><button class="a-btn">Rechercher</button></form>
  ${list.length ? html`<div class="scroll"><table class="grid-table"><thead><tr><th>Membre</th><th>État</th><th>Ville</th><th>Téléphone</th><th>Inscription</th><th>Vu</th></tr></thead>
    <tbody>${list.map((u) => html`<tr><td><a class="cell" href="/admin/membres/${u.id}">${avatar(u)}<span><b>${u.name}</b><small>${ageOf(u.birthdate)} ans, ${u.gender}</small></span></a></td>
      <td>${statusBadge(u)} ${u.premium_until > Date.now() && badge('gold', 'Premium')}</td><td>${u.city}</td><td class="n">${u.phone}</td><td>${day(u.created_at)}</td><td>${time(u.last_seen)}</td></tr>`)}</tbody></table></div>
    ${pages(pager, (p) => url(filter, p))}`
    : nothing('Aucun membre trouvé', q ? 'Vérifiez l’orthographe, ou cherchez avec une partie du numéro.' : 'Personne ne correspond à ce filtre.')}
</section>`;
};

const PAY = { paid: ['good', 'Payé'], pending: ['wait', 'En attente'] };
const payRows = (items, withName) => html`<div class="scroll"><table class="grid-table"><thead><tr><th>Date</th>${withName && html`<th>Membre</th>`}<th>Formule</th><th>État</th><th class="r">Montant</th></tr></thead>
  <tbody>${items.map((p) => html`<tr><td>${time(p.paid_at ?? p.created_at)}</td>
    ${withName && html`<td>${p.name ? html`<a href="/admin/membres/${p.user_id}">${p.name}</a>` : 'Compte supprimé'}</td>`}
    <td>${PLANS[p.plan]?.label ?? p.plan}</td><td>${badge(...PAY[p.status])} ${p.provider === 'demo' && badge('', 'Simulé')}</td><td class="r">${money(p.amount)}</td></tr>`)}</tbody></table></div>`;

const reportCard = (r, url, withPerson) => html`<li class="report">
  ${withPerson && html`<a class="cell" href="/admin/membres/${r.reported_id}">${avatar({ id: r.reported_id, name: r.name, photo_id: r.photo_id })}<span><b>${r.name}</b>
    <small>${r.total > 1 ? `${r.total} signalements reçus` : 'Premier signalement'}</small></span></a>`}
  <div class="what"><p><b>${REPORT_REASONS[r.reason]}</b> ${r.status === 'closed' && badge('', 'Classé')} ${r.user_status === 'suspended' && badge('bad', 'Membre suspendu')}</p>
    ${r.details && html`<p class="said">${r.details}</p>`}
    ${r.message && html`<blockquote><small>Message signalé</small>${r.message}</blockquote>`}
    ${r.message_image && html`<blockquote><small>Photo signalée</small><img src="/admin/signalements/${r.id}/photo" alt="Photo signalée" loading="lazy"></blockquote>`}
    <small>Par ${r.reporter ?? 'un compte supprimé'}, le ${time(r.created_at)}</small></div>
  ${r.status === 'open' && html`<div class="do">${withPerson && statusForm(r.reported_id, r.user_status, url, r.name)}
    <form method="post" action="/admin/signalements/${r.id}">${hidden(url)}<button class="a-btn main">Classer</button></form></div>`}</li>`;

export const member = ({ user: u, photos: pics, answers, reports: items, payments: paid, activity }) => {
  const url = `/admin/membres/${u.id}`;
  return html`
<a class="up" href="/admin/membres">← Membres</a>
${head(`${u.name}, ${ageOf(u.birthdate)} ans`, html`${statusBadge(u)} ${u.premium_until > Date.now() && badge('gold', `Premium jusqu’au ${day(u.premium_until)}`)}`, statusForm(u.id, u.status, url, u.name))}
<div class="cols">
  <div>
    <section class="panel"><h2>Photos</h2>${pics.length ? html`<div class="shots">${pics.map((p) => html`<figure><a href="/photos/${p.id}"><img src="/photos/${p.id}" alt="Photo de ${u.name}" loading="lazy"></a>
      ${p.status === 'pending' ? badge('wait', 'À vérifier') : badge('good', 'Visible')}
      <form method="post" action="/admin/photos/${p.id}" ${p.status === 'approved' && html`data-confirm="Retirer cette photo ? Elle sera effacée définitivement."`}>${hidden(url)}
        ${p.status === 'pending' ? html`<button class="a-btn main" name="action" value="approve">Valider</button><button class="a-btn danger" name="action" value="reject">Refuser</button>`
    : html`<button class="a-btn danger" name="action" value="remove">Retirer</button>`}</form></figure>`)}</div>` : html`<p class="muted">Aucune photo.</p>`}</section>
    <section class="panel"><h2>Profil</h2>
      ${u.bio && html`<p class="said">${u.bio}</p>`}${facts(u)}
      ${answers.map((a) => html`<div class="answered"><small>${QUESTIONS[a.question]}</small>${a.answer}</div>`)}
      ${!u.bio && !answers.length && html`<p class="muted">Profil presque vide : ni présentation, ni réponse.</p>`}</section>
    <section class="panel"><h2>Signalements reçus</h2>${items.length ? html`<ul class="plain">${items.map((r) => reportCard(r, url, false))}</ul>` : html`<p class="muted">Aucun signalement.</p>`}</section>
    ${paid.length > 0 && html`<section class="panel"><h2>Paiements</h2>${payRows(paid)}</section>`}
  </div>
  <div>
    <section class="panel"><h2>Informations</h2><dl class="info">
      <dt>Téléphone</dt><dd class="n">${u.phone}</dd><dt>Ville</dt><dd>${u.city}</dd><dt>Recherche</dt><dd>${u.seeking === 'femme' ? 'Une femme' : 'Un homme'}, ${INTENTS[u.intent]}</dd>
      <dt>Inscription</dt><dd>${day(u.created_at)}</dd><dt>Dernière visite</dt><dd>${time(u.last_seen)}</dd></dl></section>
    <section class="panel"><h2>Activité</h2><dl class="info">${activity.map(([l, v]) => html`<dt>${l}</dt><dd>${num(v)}</dd>`)}</dl></section>
  </div>
</div>`;
};

// ---------- Photos, signalements, paiements, réglages ----------
export const photos = ({ photos: list }) => html`
${head('Photos à vérifier', 'Le visage doit être visible. Refusez la nudité, les célébrités, les enfants seuls et les numéros écrits sur la photo.')}
${list.length ? html`<div class="review">${list.map((p) => html`<figure class="panel flush"><a href="/photos/${p.id}"><img src="/photos/${p.id}" alt="Photo de ${p.name}" loading="lazy"></a>
  <figcaption><a href="/admin/membres/${p.user_id}"><b>${p.name}</b></a><small>${ageOf(p.birthdate)} ans, ${p.city}</small><small>${time(p.created_at)}</small></figcaption>
  <form method="post" action="/admin/photos/${p.id}"><button class="a-btn main" name="action" value="approve">Valider</button><button class="a-btn danger" name="action" value="reject">Refuser</button></form></figure>`)}</div>`
    : html`<section class="panel">${nothing('Tout est vérifié', 'Les nouvelles photos apparaîtront ici.')}</section>`}`;

export const reports = ({ closed, items }) => html`
${head('Signalements', 'Vous voyez seulement le message signalé, pas le reste de la conversation.')}
<section class="panel flush">${tabs([['/admin/signalements', 'À traiter', !closed], ['/admin/signalements?etat=classes', 'Classés', closed]])}
  ${items.length ? html`<ul class="plain padded">${items.map((r) => reportCard(r, '/admin/signalements', true))}</ul>`
    : closed ? nothing('Aucun signalement classé', 'Ceux que vous traitez seront gardés ici.') : nothing('Rien à traiter', 'Les nouveaux signalements apparaîtront ici.')}</section>`;

export const payments = ({ items, total, pager, earned }) => html`
${head('Paiements', `${money(earned)} encaissés au total, sans compter les paiements simulés`)}
<section class="panel flush">${total ? html`${payRows(items, true)}${pages(pager, (p) => `/admin/paiements?page=${p}`)}` : nothing('Aucun paiement', 'Les abonnements Premium apparaîtront ici.')}</section>`;

export const settings = ({ user, pushKey }) => html`
${head('Réglages')}
<section class="panel"><h2>Alertes sur cet appareil</h2>
  <p>Recevez une alerte quand une photo ou un signalement attend votre décision.</p>
  <p class="stack-row"><button class="a-btn main" id="notif" data-key="${pushKey}" hidden>Activer les notifications</button><button class="a-btn" id="install" hidden>Installer l’application</button></p>
  <p class="muted" id="notif-status" role="status">Sur iPhone : touchez Partager, puis « Sur l’écran d’accueil », et ouvrez le site depuis cette icône pour activer les alertes.</p></section>
<section class="panel"><h2>Mon compte</h2><p class="n">${user.phone}</p><form method="post" action="/deconnexion"><button class="a-btn">Se déconnecter</button></form></section>`;
