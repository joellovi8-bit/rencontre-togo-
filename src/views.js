import { html } from './html.js';
import { CITIES, DETAILS, INTENTS, INTERESTS, LANGUAGES, PLANS, QUESTIONS, REPORT_REASONS, config } from './config.js';
import { LOOKS, portrait } from './portraits.js';
import { ageOf, yearsAgo } from './util.js';

const money = (n) => `${n.toLocaleString('fr-FR')} F CFA`;
export const day = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lome' });
export const time = (t) => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lome' });
const options = (entries, selected) =>
  entries.map(([v, l]) => html`<option value="${v}" ${v === selected && html`selected`}>${l}</option>`);
const cityOptions = (selected) => options(CITIES.map((c) => [c, c]), selected);
const radios = (name, entries, selected) => entries.map(([v, l]) => html`
  <label class="choice"><input type="radio" name="${name}" value="${v}" required ${v === selected && html`checked`}><span>${l}</span></label>`);

export const avatar = (u, size = '') => html`
  <div class="avatar tone${u.id % 5} ${size}">${u.photo_id
    ? html`<img src="/photos/${u.photo_id}" alt="Photo de ${u.name}" loading="lazy">`
    : html`<span aria-hidden="true">${[...u.name][0].toUpperCase()}</span>`}</div>`;

const adminIcon = (d) => html`<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ADMIN_MENU = [
  ['/admin', 'Accueil', 'M4 11l8-7 8 7v9h-5v-6H9v6H4z'],
  ['/admin/membres', 'Membres', 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.3 3.3 0 0 1 0 6.2M18 14.5c2.200.8 3.500 2.800 3.500 5.500'],
  ['/admin/photos', 'Photos', 'M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17M15.500 9h.01', 'photos'],
  ['/admin/signalements', 'Signalements', 'M5 21V4h12l-2.500 4L17 12H5', 'reports'],
  ['/admin/paiements', 'Paiements', 'M3 6h18v12H3zM3 10h18M7 15h3'],
  ['/admin/reglages', 'Réglages', 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z'],
];
/** Cadre de l'administration : menu à gauche, recherche en haut. */
const adminShell = ({ path, admin, notice, error, trial }, body) => html`<body class="admin">
${trial && html`<p class="trial">Version d’essai : aucun SMS ni paiement n’est réel.</p>`}
<header class="a-top"><a class="brand" href="/admin">${config.appName}</a>
  <form method="get" action="/admin/membres" role="search"><label class="sr" for="q">Rechercher un membre</label><input id="q" type="search" name="q" maxlength="60" placeholder="Rechercher un membre" value="${admin.q}"></form></header>
<div class="a-body"><nav class="a-menu" aria-label="Administration">${ADMIN_MENU.map(([href, label, d, count]) => html`
  <a href="${href}" ${(href === '/admin' ? path === href : path.startsWith(href)) && html`aria-current="page"`}>${adminIcon(d)}<span>${label}</span>${count && admin[count] > 0 && html`<b class="count">${admin[count]}</b>`}</a>`)}</nav>
<main>${notice && html`<p class="flash" role="status">${notice}</p>`}${error && html`<p class="flash bad" role="alert">${error}</p>`}
${body}</main></div></body>`;

export function layout({ title, user, path = '', unread = 0, notice, error, wide, gate, trial, admin }, body) {
  const link = (href, label, badge) => html`
    <a href="${href}" ${path.startsWith(href) && html`aria-current="page"`}>${label}${badge > 0 && html` <b class="count">${badge}</b>`}</a>`;
  return `<!doctype html>${html`
<html lang="fr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · ${config.appName}</title>
<meta name="description" content="Rencontres sérieuses entre célibataires au Togo et dans la diaspora.">
<meta name="theme-color" content="#f3f7fb"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Rencontre">
<link rel="icon" href="/icon.svg"><link rel="apple-touch-icon" href="/icon-180.png"><link rel="manifest" href="/manifest.webmanifest">
<link rel="stylesheet" href="/style.css">
<script src="/app.js" defer></script>${admin && html`<link rel="stylesheet" href="/admin.css"><script src="/admin.js" defer></script>`}
</head>${admin ? adminShell({ path, admin, notice, error, trial }, body) : html`<body>
${trial && html`<p class="trial">Version d’essai : les profils d’exemple sont fictifs, aucun SMS ni paiement n’est réel.</p>`}
<header class="top"><a class="brand" href="/">${config.appName}</a>
${gate ? '' : user
    ? html`<nav class="tabs" aria-label="Navigation principale">
        ${user.role === 'admin'
    ? link('/admin', 'Administration')
    : html`${link('/decouvrir', 'Découvrir')}${link('/messages', 'Messages', unread)}${link('/premium', 'Premium')}`}
        ${link('/profil', 'Profil')}</nav>`
    : html`<nav class="guest"><a href="/connexion">Connexion</a><a class="btn small" href="/inscription">S’inscrire</a></nav>`}
</header>
<main class="${wide ? 'wide' : ''}">
${notice && html`<p class="flash" role="status">${notice}</p>`}
${error && html`<p class="flash bad" role="alert">${error}</p>`}
${body}</main>
<footer>${!gate && html`<a href="/securite">Conseils de sécurité</a><a href="/confidentialite">Vie privée</a>`}<span>Réservé aux plus de 18 ans</span></footer>
</body>`}</html>`}`;
}

const teaser = (look, name, question, answer) => html`
  <figure class="${look}"><div>${portrait(LOOKS[look])}</div><figcaption><small>${question}</small><b>${answer}</b><span>${name}</span></figcaption></figure>`;

export const landing = () => html`
<section class="hero">
  <h1>On se plaît d’abord en se lisant.</h1>
  <div class="lead"><p>Ici, chaque profil répond à de vraies questions. Vous savez quoi dire dès le premier message.</p>
    <p class="go"><a class="btn" href="/inscription">Créer mon profil</a><span class="muted">Gratuit, en deux minutes</span></p></div>
  <div class="wall">
    ${teaser('akouvi', 'Akouvi, de la diaspora', QUESTIONS.pays, 'Le bruit du marché et les blagues de ma tante.')}
    ${teaser('kodjo', 'Kodjo, Sokodé', QUESTIONS.voyage, 'Tout le Togo en moto.')}
    ${teaser('essi', 'Essi, Kpalimé', QUESTIONS.defaut, 'Je chante faux, avec conviction.')}
  </div>
  <p class="muted note">Profils d’exemple, portraits dessinés.</p>
</section>
<section class="steps"><h2>De la première réponse au premier rendez-vous</h2>
  <ol><li><h3>Répondez</h3><p>Choisissez trois questions. Deux phrases suffisent pour donner envie de vous connaître.</p></li>
  <li><h3>Aimez une réponse</h3><p>Pas seulement une photo : dites ce qui vous a plu chez l’autre.</p></li>
  <li><h3>Écrivez-vous</h3><p>Si c’est réciproque, la conversation s’ouvre, et le sujet est déjà trouvé.</p></li></ol></section>
<section class="trust"><div class="afi">${portrait(LOOKS.afi)}</div><div>
  <h2>Vous gardez la main</h2>
  <dl><dt>Votre numéro reste caché</dt><dd>Il sert à vous connecter, jamais à vous contacter.</dd>
  <dt>Les photos sont regardées une par une</dt><dd>Rien ne s’affiche avant d’avoir été validé.</dd>
  <dt>Personne ne vous écrit sans votre accord</dt><dd>Il faut s’être plu tous les deux. Bloquer ou signaler prend deux secondes.</dd></dl>
  <p><a href="/securite">Nos conseils pour un premier rendez-vous</a></p></div></section>
<section class="last"><h2>Quelle est votre réponse ?</h2><p>« ${QUESTIONS.dimanche} », pour commencer.</p><a class="btn" href="/inscription">Créer mon profil</a></section>`;

const profileFields = (v) => html`
  <label>Prénom ou pseudo<input name="name" required minlength="2" maxlength="30" autocomplete="given-name" value="${v.name}"></label>
  <label>Ville<select name="city" required><option value="">Choisir…</option>${cityOptions(v.city)}</select></label>
  <label>Ce que je cherche<select name="intent" required><option value="">Choisir…</option>${options(Object.entries(INTENTS), v.intent)}</select></label>`;

export const signup = (v = {}) => html`
<form method="post" action="/inscription" class="card">
  <h1>Créer mon profil</h1>
  ${profileFields(v)}
  <fieldset><legend>Je suis</legend>${radios('gender', [['femme', 'Une femme'], ['homme', 'Un homme']], v.gender)}</fieldset>
  <fieldset><legend>Je souhaite rencontrer</legend>${radios('seeking', [['femme', 'Une femme'], ['homme', 'Un homme']], v.seeking)}</fieldset>
  <label>Date de naissance<input type="date" name="birthdate" required max="${yearsAgo(18)}" value="${v.birthdate}"><small>Seul votre âge est affiché.</small></label>
  <label>Numéro de téléphone<input type="tel" name="phone" required autocomplete="tel" placeholder="90 00 00 00" value="${v.phone}"><small>Il sert à vous connecter et n’est jamais montré aux autres membres. Hors du Togo, ajoutez l’indicatif, par exemple +33.</small></label>
  <label>Mot de passe<input type="password" name="password" required minlength="8" maxlength="100" autocomplete="new-password"><small>8 caractères au minimum.</small></label>
  <label class="check"><input type="checkbox" name="accept" value="1" required><span>J’ai plus de 18 ans et j’ai lu la page <a href="/confidentialite">Vie privée</a>.</span></label>
  <button class="btn">Créer mon profil</button>
</form>`;

export const login = (v = {}) => html`
<form method="post" action="/connexion" class="card">
  <h1>Connexion</h1>
  <label>Numéro de téléphone<input type="tel" name="phone" required autocomplete="username" value="${v.phone}"></label>
  <label>Mot de passe<input type="password" name="password" required autocomplete="current-password"></label>
  <button class="btn">Se connecter</button>
  <p><a href="/mot-de-passe-oublie">Mot de passe oublié ?</a></p>
  <p class="muted">Pas encore de compte ? <a href="/inscription">S’inscrire</a></p>
</form>`;

const codeField = html`<label>Code reçu par SMS<input name="code" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,8}" maxlength="8" placeholder="123456"></label>`;
const testNote = (testCode) => testCode && html`<p class="flash">Mode test, aucun SMS envoyé. Votre code : <b>${testCode}</b></p>`;

export const verify = ({ user, sent, testCode }) => html`
<section class="card"><h1>Vérifier mon numéro</h1>
  ${testNote(testCode)}
  ${sent ? html`<form method="post" action="/verification/code" class="stack">
      <p>Entrez le code envoyé au ${user.phone}. Il est valable 10 minutes.</p>
      ${codeField}<button class="btn">Valider</button></form>
    <form method="post" action="/verification/envoyer"><button class="link">Envoyer un nouveau code</button></form>`
    : html`<form method="post" action="/verification/envoyer" class="stack">
      <p>Pour limiter les faux profils, chaque membre confirme son numéro avant son premier j’aime. Nous enverrons un code par SMS au <b>${user.phone}</b>.</p>
      <button class="btn">Recevoir le code</button></form>`}
</section>
<details><summary>Ce n’est pas le bon numéro ?</summary>
  <form method="post" action="/verification/numero" class="stack">
    <label>Nouveau numéro<input type="tel" name="phone" required autocomplete="tel" placeholder="90 00 00 00"></label>
    <button class="btn small">Changer le numéro</button></form></details>`;

export const forgot = (v = {}) => html`
<form method="post" action="/mot-de-passe-oublie" class="card">
  <h1>Mot de passe oublié</h1>
  <p>Indiquez le numéro de votre compte. Nous vous enverrons un code par SMS pour choisir un nouveau mot de passe.</p>
  <label>Numéro de téléphone<input type="tel" name="phone" required autocomplete="username" value="${v.phone}"></label>
  <button class="btn">Recevoir le code</button><a href="/connexion">Retour à la connexion</a>
</form>`;

export const trialForgot = () => html`<section class="card"><h1>Mot de passe oublié</h1>
  <p>Pendant l’essai, aucun SMS n’est envoyé. Demandez un nouveau mot de passe à la personne qui vous a invité.</p>
  <p><a href="/connexion">Retour à la connexion</a></p></section>`;

export const gate = () => html`
<form method="post" action="/acces" class="card">
  <h1>Accès réservé</h1>
  <p>Le site est en cours d’essai. Entrez le mot de passe reçu avec votre invitation.</p>
  <label>Mot de passe d’accès<input type="password" name="password" required maxlength="200" autocomplete="current-password"></label>
  <button class="btn">Entrer</button>
</form>`;

export const reset = ({ phone, testCode }) => html`
<form method="post" action="/nouveau-mot-de-passe" class="card">
  <h1>Nouveau mot de passe</h1>
  ${testNote(testCode)}
  <p>Si un compte existe avec le ${phone}, un code lui a été envoyé. Il est valable 10 minutes.</p>
  <input type="hidden" name="phone" value="${phone}" autocomplete="username">
  ${codeField}
  <label>Nouveau mot de passe<input type="password" name="password" required minlength="8" maxlength="100" autocomplete="new-password"><small>8 caractères au minimum. Vos autres appareils seront déconnectés.</small></label>
  <button class="btn">Enregistrer</button>
  <p class="muted">Rien reçu après une minute ? <a href="/mot-de-passe-oublie">Demander un autre code</a></p>
</form>`;

const likedBy = (n) => (n === 1 ? '1 personne vous a aimé' : `${n} personnes vous ont aimé`);

const verified = (p) => p.phone_verified_at && html`<span class="verified"><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><circle cx="10" cy="10" r="10" fill="#1746ff"/><path d="M5.5 10.5L8.7 13.5L14.5 7" fill="none" stroke="#fff" stroke-width="2.2"/></svg>Numéro vérifié</span>`;

/** « En ligne », « Actif aujourd’hui »… sauf si la personne le cache. */
export function presence(p, now = Date.now()) {
  if (!p.show_online || !p.last_seen) return null;
  const ago = now - p.last_seen;
  if (ago < 10 * 60e3) return 'En ligne';
  if (ago < 864e5) return 'Actif aujourd’hui';
  if (ago < 7 * 864e5) return 'Actif cette semaine';
  return null;
}
const presenceTag = (p) => presence(p) && html`<span class="presence ${presence(p) === 'En ligne' ? 'on' : ''}">${presence(p)}</span>`;
const split = (v) => (v ? v.split(',').filter(Boolean) : []);
const label = (group, key) => DETAILS[group].options[key];
const height = (cm) => cm && `${(cm / 100).toFixed(2).replace('.', ',')} m`;

export const facts = (p) => {
  const items = [
    height(p.height), p.job, p.education && label('education', p.education), p.religion && label('religion', p.religion),
    p.children && label('children', p.children), split(p.languages).map((l) => LANGUAGES[l]).filter(Boolean).join(', '),
  ].filter(Boolean);
  const interests = split(p.interests).map((i) => INTERESTS[i]).filter(Boolean);
  return html`${items.length > 0 && html`<ul class="facts">${items.map((i) => html`<li>${i}</li>`)}</ul>`}
    ${interests.length > 0 && html`<ul class="chips">${interests.map((i) => html`<li>${i}</li>`)}</ul>`}`;
};

const star = (on) => html`<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.2l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`;

/** Un profil complet. `hidden` contient les champs du formulaire ; sans lui, on ne peut pas aimer. */
const fullProfile = ({ person, photos, answers, hidden, heading = 'h1', footer, superLikedMe, favorite, swipe }) => {
  const title = html`${person.name}, ${ageOf(person.birthdate)} ans`;
  const more = photos.slice(1);
  const picture = (p) => p && html`<img class="more" src="/photos/${p.id}" alt="Autre photo de ${person.name}" loading="lazy">`;
  const favButton = html`<button class="fav ${favorite ? 'on' : ''}" formaction="/membres/${person.id}/favori" formnovalidate
    aria-pressed="${favorite ? 'true' : 'false'}" title="${favorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}">${star(favorite)}<span class="sr">Favori</span></button>`;
  const inner = html`
  <div class="photo">${avatar(person, 'big')}<b class="stamp" aria-hidden="true"></b>
    ${superLikedMe && html`<span class="superbadge">${star(true)} Vous a fait un super like</span>`}</div>
  <div class="read">
    <div class="titlebar">${heading === 'h1' ? html`<h1>${title}</h1>` : html`<h2 class="name">${title}</h2>`}${favButton}</div>
    <p class="meta">${person.city} · ${INTENTS[person.intent]} ${presenceTag(person)} ${verified(person)}</p>
    ${person.bio && html`<p class="bio">${person.bio}</p>`}
    ${facts(person)}
    ${answers.map((a, i) => html`<section class="qa"><h3>${QUESTIONS[a.question]}</h3><p>${a.answer}</p>
      ${hidden && html`<button class="soft" name="question" value="${a.question}">J’aime cette réponse</button>`}</section>${picture(more[i])}`)}
    ${more.slice(answers.length).map(picture)}
    ${!person.bio && !answers.length && html`<p class="muted">${person.name} n’a pas encore répondu aux questions.</p>`}
  </div>
  ${footer}`;
  return html`<form method="post" action="/swipe" class="person ${swipe ? 'swipe' : ''}">${hidden || html`<input type="hidden" name="id" value="${person.id}">`}${inner}</form>`;
};
const swipeFields = (person, back) => html`<input type="hidden" name="id" value="${person.id}">${back && html`<input type="hidden" name="back" value="${back}">`}`;
const icon = {
  pass: html`<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>`,
  like: html`<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 20.5C5.5 15.3 2.5 12.2 2.5 8.4a4.9 4.9 0 0 1 9.5-1.7 4.9 4.9 0 0 1 9.5 1.7c0 3.8-3 6.9-9.5 12.1z" fill="currentColor"/></svg>`,
  back: html`<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M9 5L4 10l5 5M4.5 10H15a5 5 0 0 1 0 10h-3" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
};
const swipeButtons = (person, { note, superLeft = 1, canRewind, premium } = {}) => html`<div class="actions four">
  ${canRewind !== undefined ? html`<button class="round back" formaction="/swipe/retour" formnovalidate ${!canRewind && premium && html`disabled`} title="Revenir au profil précédent${premium ? '' : ' (Premium)'}">${icon.back}<span class="sr">Retour</span></button>` : html`<span></span>`}
  <button class="btn ghost" name="kind" value="pass" aria-label="Passer" title="Passer">${icon.pass}<span class="wide-only">Passer</span></button>
  <button class="round super" name="kind" value="super" title="Super like : ${superLeft} restant${superLeft > 1 ? 's' : ''}">${star(true)}<span class="sr">Super like</span></button>
  <button class="btn" name="kind" value="like" aria-label="J’aime ${person.name}">${icon.like}<span>J’aime<span class="wide-only"> ${person.name}</span></span></button>${note}</div>`;

const selectFrom = (name, entries, selected, empty = 'Peu importe') => html`<select name="${name}"><option value="">${empty}</option>${options(entries, selected)}</select>`;

export const discover = ({ person, photos, answers, filters, likers, likesLeft, superLeft, premium, superLikedMe, favorite, canRewind, boosted, visitors }) => html`
<h1 class="sr">Découvrir</h1>
<div class="tools">
<details class="filters"><summary>${filters.city || 'Toutes les villes'}, ${filters.min} à ${filters.max} ans${filters.advanced > 0 && ` · ${filters.advanced} critère${filters.advanced > 1 ? 's' : ''} de plus`}</summary>
  <form method="get" action="/decouvrir">
    <label>Ville<select name="ville"><option value="">Toutes</option>${cityOptions(filters.city)}</select></label>
    <label>Âge minimum<input type="number" name="min" min="18" max="99" value="${filters.min}"></label>
    <label>Âge maximum<input type="number" name="max" min="18" max="99" value="${filters.max}"></label>
    <label>Recherche<select name="intention"><option value="">Peu importe</option>${options(Object.entries(INTENTS), filters.intent)}</select></label>
    <label>Religion${selectFrom('religion', Object.entries(DETAILS.religion.options), filters.religion)}</label>
    <label>Enfants${selectFrom('enfants', Object.entries(DETAILS.children.options), filters.children)}</label>
    <label>Études${selectFrom('etudes', Object.entries(DETAILS.education.options), filters.education)}</label>
    <label>Taille minimum (cm)<input type="number" name="taille" min="140" max="220" placeholder="Peu importe" value="${filters.height || ''}"></label>
    <label>Centre d’intérêt${selectFrom('interet', Object.entries(INTERESTS), filters.interest)}</label>
    <label class="check"><input type="checkbox" name="verifie" value="1" ${filters.verified && html`checked`}><span>Numéro vérifié</span></label>
    <label class="check"><input type="checkbox" name="photo" value="1" ${filters.photo && html`checked`}><span>Avec photo</span></label>
    <div class="go"><button class="btn small">Rechercher</button><a href="/decouvrir">Tout effacer</a></div>
  </form></details>
<nav class="shortcuts" aria-label="Raccourcis">
  ${likers > 0 && html`<a class="strip" href="/likes">${likedBy(likers)}</a>`}
  <a href="/visites">Visites${visitors > 0 && html` <b class="count">${visitors}</b>`}</a>
  <a href="/favoris">Favoris</a>
  ${boosted ? html`<span class="boost on">Boost actif</span>`
    : html`<form method="post" action="/boost"><button class="boost" title="Votre profil en premier pendant 30 minutes${premium ? '' : ' (Premium)'}">Boost</button></form>`}
</nav></div>
${person ? fullProfile({
    person, photos, answers, heading: 'h2', hidden: swipeFields(person, filters.query), superLikedMe, favorite, swipe: true,
    footer: swipeButtons(person, {
      superLeft, canRewind, premium,
      note: html`<small>${!premium && html`${likesLeft} j’aime gratuit${likesLeft > 1 ? 's' : ''} · `}${superLeft} super like${superLeft > 1 ? 's' : ''} · Faites glisser la photo</small>`,
    }),
  })
    : html`<div class="empty"><h2>Plus personne pour le moment</h2><p>Élargissez vos critères ou revenez demain.</p><a class="btn small" href="/decouvrir">Enlever les filtres</a>
      ${canRewind && html`<form method="post" action="/swipe/retour"><button class="link">Revenir au dernier profil passé</button></form>`}</div>`}`;

export const member = ({ person, photos, answers, match, superLikedMe, favorite }) => html`
${fullProfile({
    person, photos, answers, hidden: !match && swipeFields(person), superLikedMe, favorite,
    footer: match ? html`<div class="actions one"><a class="btn" href="/messages/${match.id}">Écrire à ${person.name}</a></div>` : swipeButtons(person),
  })}
<details class="danger"><summary>Signaler ou bloquer ${person.name}</summary>
  <form method="post" action="/membres/${person.id}/signaler">
    <label>Raison<select name="reason" required><option value="">Choisir…</option>${options(Object.entries(REPORT_REASONS))}</select></label>
    <label>Détails (facultatif)<textarea name="details" maxlength="1000" rows="3"></textarea></label>
    <button class="btn small">Signaler et bloquer</button>
  </form>
  <form method="post" action="/membres/${person.id}/bloquer" data-confirm="Bloquer ${person.name} ? Vous ne vous verrez plus.">
    <button class="btn ghost small">Bloquer sans signaler</button></form>
</details>`;

export const matched = ({ match, person, me }) => html`
<section class="its-a-match">
  <div class="pair">${avatar(me, 'mid')}${avatar(person, 'mid')}</div>
  <h1>C’est un match !</h1>
  <p>${person.name} et vous vous plaisez. Le premier message est souvent le plus simple : parlez d’une de ses réponses.</p>
  <a class="btn" href="/messages/${match.id}">Écrire à ${person.name}</a>
  <a class="btn ghost" href="/decouvrir">Continuer à découvrir</a>
</section>`;

const peopleList = (people, extra) => html`<ul class="list">${people.map((p) => html`<li><a href="/membres/${p.id}">${avatar(p)}<span><b>${p.name}, ${ageOf(p.birthdate)} ans</b><small>${extra(p)}</small></span>${presence(p) === 'En ligne' && html`<span class="dot" title="En ligne"></span>`}</a></li>`)}</ul>`;

export const favorites = ({ people }) => html`
<h1>Mes favoris</h1>
${people.length ? peopleList(people, (p) => p.city)
    : html`<div class="empty"><p>Touchez l’étoile sur un profil pour le retrouver ici.</p><a class="btn small" href="/decouvrir">Découvrir des profils</a></div>`}`;

const visits = (n) => (n === 1 ? '1 personne a regardé votre profil' : `${n} personnes ont regardé votre profil`);
export const visitors = ({ people, premium, count }) => html`
<h1>Visites de mon profil</h1>
<p class="muted">Ces 30 derniers jours.</p>
${count === 0 ? html`<div class="empty"><p>Personne pour le moment. Une photo et trois réponses attirent plus de visites.</p><a class="btn small" href="/profil">Compléter mon profil</a></div>`
    : premium ? peopleList(people, (p) => `${p.city} · ${time(p.visited_at)}`)
      : html`<div class="empty"><h2>${visits(count)}</h2><p>Avec Premium, voyez qui est venu et revenez vers ces personnes.</p><a class="btn" href="/premium">Voir les offres</a></div>`}`;

export const likes = ({ people, premium, count }) => html`
<h1>Ils vous ont aimé</h1>
${count === 0 ? html`<div class="empty"><p>Personne pour le moment. Une présentation complète et une photo aident beaucoup.</p><a class="btn small" href="/profil">Compléter mon profil</a></div>`
    : premium ? html`<ul class="list">${people.map((p) => html`<li><a href="/membres/${p.id}">${avatar(p)}<span><b>${p.name}, ${ageOf(p.birthdate)} ans</b><small>${p.super ? 'Vous a fait un super like' : p.liked ? html`A aimé votre réponse à « ${QUESTIONS[p.liked]} »` : p.city}</small></span></a></li>`)}</ul>`
      : html`<div class="empty"><h2>${likedBy(count)}</h2><p>Avec Premium, voyez tout de suite de qui il s’agit. Sinon, vous les croiserez peut-être dans Découvrir.</p><a class="btn" href="/premium">Voir les offres</a></div>`}`;

export const matches = ({ items }) => html`
<h1>Messages</h1>
${items.length ? html`<ul class="list">${items.map((m) => html`<li><a href="/messages/${m.match_id}">${avatar(m)}
  <span><b>${m.name}</b><small class="ellipsis">${m.last_body || 'Vous vous êtes plu. Écrivez le premier message.'}</small></span>${m.unread > 0 && html`<b class="count">${m.unread}</b>`}</a></li>`)}</ul>`
    : html`<div class="empty"><h2>Aucune conversation</h2><p>Quand deux personnes s’aiment, leur conversation s’ouvre ici.</p><a class="btn small" href="/decouvrir">Découvrir des profils</a></div>`}`;

const bubble = (m, me, matchId) => html`<li class="${m.sender_id === me ? 'mine' : ''}" data-id="${m.id}">${m.image
  ? html`<img class="sent" src="/messages/${matchId}/photos/${m.id}" alt="Photo envoyée" loading="lazy">` : html`<p>${m.body}</p>`}<time>${time(m.created_at)}</time>${m.sender_id !== me && html`<a class="flag" href="/messages/${matchId}/signaler/${m.id}">Signaler</a>`}</li>`;

export const reportMessage = ({ match, person, message }) => html`
<form method="post" action="/messages/${match.id}/signaler/${message.id}" class="card"><h1>Signaler ce message</h1>
  <p class="flash">${message.image ? html`<img class="reported" src="/messages/${match.id}/photos/${message.id}" alt="Photo reçue">` : message.body}</p>
  <p>Notre équipe verra ce message, pas le reste de la conversation. ${person.name} sera bloqué et ne saura pas que vous avez signalé.</p>
  <label>Raison<select name="reason" required><option value="">Choisir…</option>${options(Object.entries(REPORT_REASONS))}</select></label>
  <label>Détails (facultatif)<textarea name="details" maxlength="1000" rows="3"></textarea></label>
  <button class="btn">Signaler et bloquer</button><a href="/messages/${match.id}">Annuler</a></form>`;

export const chat = ({ match, person, messages, liked, me, superLikedMe }) => {
  const seen = messages.filter((m) => m.sender_id === me && m.read_at).at(-1)?.id ?? 0;
  return html`
<section class="chat">
  <header><a href="/messages" aria-label="Retour aux messages">←</a><a class="who" href="/membres/${person.id}">${avatar(person)}<span><b>${person.name}</b>${presence(person) && html`<small>${presence(person)}</small>`}</span></a></header>
  <ol id="thread" data-match="${match.id}" data-last="${messages.at(-1)?.id ?? 0}" data-seen="${seen}" aria-live="polite">
    ${messages.length === 0 && html`<li class="hint matched"><h1>Vous vous êtes plu !</h1></li>`}
    ${superLikedMe && html`<li class="hint quote"><small>${person.name} vous a fait un super like</small></li>`}
    ${liked.map((l) => html`<li class="hint quote"><small>${l.from_id === me ? `Vous avez aimé la réponse de ${person.name}` : `${person.name} a aimé votre réponse`}</small><b>${QUESTIONS[l.question]}</b><span>${l.answer}</span></li>`)}
    ${messages.length === 0 && html`<li class="hint">N’envoyez jamais d’argent à une personne que vous n’avez pas rencontrée.</li>`}
    ${messages.map((m) => bubble(m, me, match.id))}
  </ol>
  <p id="seen" class="seen" ${!seen && html`hidden`}>Vu</p>
  <form method="post" action="/messages/${match.id}" class="composer">
    <label class="attach" title="Envoyer une photo"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 7h3l2-2.5h6L17 7h3v12H4z M12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg><span class="sr">Envoyer une photo</span><input type="file" id="chat-photo" accept="image/*" data-match="${match.id}"></label>
    <label class="sr" for="body">Votre message</label>
    <input id="body" name="body" required maxlength="1000" autocomplete="off" placeholder="Votre message" autofocus><button class="btn">Envoyer</button></form>
  <p id="chat-status" class="muted" role="status"></p>
</section>`;
};

export const premium = ({ user, mode }) => html`
<h1>Premium</h1>
${user.premium_until > Date.now() && html`<p class="flash">Votre abonnement est actif jusqu’au ${day(user.premium_until)}.</p>`}
<ul class="perks"><li>J’aime illimités, au lieu de ${config.freeLikesPerDay} par jour</li><li>Voir qui vous a aimé</li><li>Voir qui a regardé votre profil</li><li>${config.superLikesPerDay.premium} super likes par jour, au lieu de ${config.superLikesPerDay.free}</li><li>Revenir sur un profil passé par erreur</li><li>Un Boost par jour : votre profil en premier pendant ${config.boostMinutes} minutes</li></ul>
<p>Les messages restent gratuits pour tout le monde. Pas de renouvellement automatique.</p>
${mode === 'off' && html`<p class="flash bad">Le paiement n’est pas encore ouvert.</p>`}
<form method="post" action="/premium" class="plans">${Object.entries(PLANS).map(([id, p]) => html`
  <button name="plan" value="${id}" ${mode === 'off' && html`disabled`}><span>${p.label}</span><b>${money(p.amount)}</b></button>`)}</form>`;

export const demoPayment = ({ payment }) => html`
<form method="post" action="/paiement/${payment.reference}" class="card">
  <h1>Paiement de démonstration</h1>
  <p><b>${PLANS[payment.plan].label}</b> : ${money(payment.amount)}</p>
  <p class="flash">Aucun argent n’est prélevé. Cette page sera remplacée par le paiement Mobile Money.</p>
  <button class="btn">Simuler le paiement</button><a href="/premium">Annuler</a>
</form>`;

const missing = (user, photos, answers) => [
  photos.length === 0 && 'une photo',
  answers.length < config.maxAnswers && (answers.length ? `${config.maxAnswers - answers.length} réponse${config.maxAnswers - answers.length > 1 ? 's' : ''}` : 'trois réponses'),
  !user.bio && 'une présentation',
].filter(Boolean);

const checkboxes = (name, entries, selected) => html`<div class="ticks">${entries.map(([v, l]) => html`
  <label class="tick"><input type="checkbox" name="${name}" value="${v}" ${selected.includes(v) && html`checked`}><span>${l}</span></label>`)}</div>`;

const detailFields = (u) => html`
  <div class="two">
    <label>Taille (cm)<input type="number" name="height" min="140" max="220" inputmode="numeric" placeholder="170" value="${u.height}"></label>
    <label>Métier<input name="job" maxlength="60" placeholder="Comptable, commerçante…" value="${u.job}"></label>
  </div>
  <div class="two">${Object.entries(DETAILS).map(([name, d]) => html`<label>${d.label}${selectFrom(name, Object.entries(d.options), u[name], 'Ne pas dire')}</label>`)}</div>
  <fieldset class="block"><legend>Langues parlées</legend>${checkboxes('languages', Object.entries(LANGUAGES), split(u.languages))}</fieldset>
  <fieldset class="block"><legend>Centres d’intérêt <small>(${config.maxInterests} au maximum)</small></legend>${checkboxes('interests', Object.entries(INTERESTS), split(u.interests))}</fieldset>`;

export const profile = ({ user, photos, answers, pushKey }) => html`
<h1>Mon profil</h1>
${user.role === 'member' && missing(user, photos, answers).length > 0 && html`<p class="flash">Pour un profil complet, ajoutez ${new Intl.ListFormat('fr').format(missing(user, photos, answers))}.</p>`}
${user.role === 'member' && html`
<section class="card"><h2>Mes photos</h2>
  <div class="photos">${photos.map((p) => html`<figure><img src="/photos/${p.id}" alt="Ma photo"><figcaption>${p.status === 'approved' ? 'Visible' : 'En vérification'}</figcaption>
    <form method="post" action="/photos/${p.id}/supprimer" data-confirm="Supprimer cette photo ?"><button class="link">Supprimer</button></form></figure>`)}</div>
  ${photos.length < config.maxPhotos && html`<label class="btn small file">Ajouter une photo<input id="photo" type="file" accept="image/*"></label><p id="photo-status" class="muted" role="status">Votre visage, bien visible. ${config.maxPhotos} photos au maximum.</p>`}
</section>
<form method="post" action="/profil/reponses" class="card"><h2>Mes réponses</h2>
  <p class="muted">Deux phrases suffisent. C’est là-dessus qu’on vous écrira.</p>
  ${Array.from({ length: config.maxAnswers }, (_, i) => html`<div class="answer">
    <label><span class="sr">Question ${i + 1}</span><select name="question${i}"><option value="">Choisir une question…</option>${options(Object.entries(QUESTIONS), answers[i]?.question)}</select></label>
    <label><span class="sr">Réponse ${i + 1}</span><textarea name="answer${i}" rows="2" maxlength="160" placeholder="Votre réponse">${answers[i]?.answer}</textarea></label></div>`)}
  <button class="btn">Enregistrer mes réponses</button></form>
<form method="post" action="/profil" class="card"><h2>Mes informations</h2>
  ${profileFields(user)}
  <label>Présentation<textarea name="bio" rows="4" maxlength="500" placeholder="Votre métier, ce que vous aimez, la personne que vous espérez rencontrer">${user.bio}</textarea></label>
  ${detailFields(user)}
  <button class="btn">Enregistrer</button></form>
<section class="card" id="appli"><h2>Application et notifications</h2>
  <p>Recevez une alerte pour un nouveau match ou un nouveau message, même site fermé. Le texte des messages n’est jamais affiché.</p>
  <p class="stack-row"><button class="btn small" id="notif" data-key="${pushKey}" hidden>Activer les notifications</button>
    <button class="btn ghost small" id="install" hidden>Installer l’application</button></p>
  <p class="muted" id="notif-status" role="status">Sur iPhone : touchez Partager, puis « Sur l’écran d’accueil », et ouvrez le site depuis cette icône pour activer les notifications.</p>
</section>
<form method="post" action="/profil/options" class="card"><h2>Confidentialité</h2>
  <label class="check"><input type="checkbox" name="show_online" value="1" ${user.show_online && html`checked`}><span>Montrer aux autres quand je suis en ligne</span></label>
  <button class="btn small">Enregistrer</button></form>`}
<form method="post" action="/deconnexion" class="card"><h2>Compte</h2><p>${user.phone} · ${user.phone_verified_at ? 'numéro vérifié' : html`<a href="/verification">Vérifier mon numéro</a>`}</p><button class="btn ghost">Se déconnecter</button></form>
${user.role === 'member' && html`
<details class="danger"><summary>Supprimer mon compte</summary>
  <form method="post" action="/profil/supprimer" data-confirm="Supprimer définitivement votre compte ?">
    <p>Votre profil, vos photos et vos messages seront effacés définitivement.</p>
    <label>Mot de passe<input type="password" name="password" required autocomplete="current-password"></label>
    <button class="btn ghost small">Supprimer définitivement</button></form></details>`}`;

export const safety = () => html`<article class="prose"><h1>Conseils de sécurité</h1>
<h2>N’envoyez jamais d’argent</h2><p>Ni transfert Mobile Money, ni recharge, ni « frais de dossier ». Une personne qui en demande avant de vous rencontrer est presque toujours un escroc. Signalez-la depuis son profil.</p>
<h2>Premier rendez-vous</h2><p>Choisissez un lieu public et fréquenté, en journée. Dites à un proche où vous allez et avec qui, et gardez votre propre moyen de transport.</p>
<h2>Protégez-vous en ligne</h2><p>Ne donnez pas tout de suite votre adresse, votre lieu de travail ou vos photos intimes. Ne communiquez jamais un code reçu par SMS.</p>
<h2>En cas de danger</h2><p>Bloquez la personne et contactez la police ou la gendarmerie.</p></article>`;

export const privacy = () => html`<article class="prose"><h1>Vie privée</h1>
<h2>Ce que voient les autres membres</h2><p>Votre prénom ou pseudo, votre âge, votre ville, votre intention, votre présentation, vos réponses, les détails que vous choisissez de remplir (taille, religion, études…), vos photos validées, le fait que votre numéro est vérifié et, si vous le laissez activé, quand vous avez été en ligne. Les membres Premium voient qui a regardé leur profil. Les photos envoyées dans une conversation ne sont visibles que par la personne concernée. Votre numéro, votre date de naissance et le genre que vous souhaitez rencontrer ne sont pas affichés.</p>
<h2>Ce que nous enregistrons</h2><p>Les informations de votre profil, vos j’aime, vos messages, vos signalements et vos paiements. Nous gardons la trace des codes envoyés par SMS pendant deux jours environ, pour éviter les abus. Si vous activez les notifications, nous gardons l’adresse technique fournie par votre téléphone ; les notifications ne montrent jamais le texte de vos messages. Votre mot de passe est enregistré sous une forme illisible. Les données de localisation contenues dans vos photos sont retirées à l’envoi.</p>
<h2>Qui y a accès</h2><p>L’équipe de modération voit les profils, les photos de profil, les signalements et le message ou la photo que quelqu’un signale. Elle ne peut pas lire le reste de vos conversations. Nous n’utilisons aucun outil publicitaire ni de suivi.</p>
<h2>Supprimer vos données</h2><p>Vous pouvez supprimer votre compte à tout moment depuis la page Profil. Votre profil, vos photos et vos messages sont alors effacés. Les paiements sont conservés sans lien avec vous. Nos copies de sauvegarde sont remplacées au fur et à mesure : vos données peuvent y rester deux à trois semaines.</p></article>`;

export const message = (title, text) => html`<div class="empty"><h1>${title}</h1><p>${text}</p><a class="btn small" href="/">Retour à l’accueil</a></div>`;
