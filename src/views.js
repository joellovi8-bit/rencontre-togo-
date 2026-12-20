import { html } from './html.js';
import { CITIES, INTENTS, PLANS, QUESTIONS, REPORT_REASONS, config } from './config.js';
import { LOOKS, portrait } from './portraits.js';
import { ageOf, yearsAgo } from './util.js';

const money = (n) => `${n.toLocaleString('fr-FR')} F CFA`;
const day = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lome' });
const time = (t) => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lome' });
const options = (entries, selected) =>
  entries.map(([v, l]) => html`<option value="${v}" ${v === selected && html`selected`}>${l}</option>`);
const cityOptions = (selected) => options(CITIES.map((c) => [c, c]), selected);
const radios = (name, entries, selected) => entries.map(([v, l]) => html`
  <label class="choice"><input type="radio" name="${name}" value="${v}" required ${v === selected && html`checked`}><span>${l}</span></label>`);

const avatar = (u, size = '') => html`
  <div class="avatar tone${u.id % 5} ${size}">${u.photo_id
    ? html`<img src="/photos/${u.photo_id}" alt="Photo de ${u.name}" loading="lazy">`
    : html`<span aria-hidden="true">${[...u.name][0].toUpperCase()}</span>`}</div>`;

export function layout({ title, user, path = '', unread = 0, notice, error, wide, gate, trial }, body) {
  const link = (href, label, badge) => html`
    <a href="${href}" ${path.startsWith(href) && html`aria-current="page"`}>${label}${badge > 0 && html` <b class="count">${badge}</b>`}</a>`;
  return `<!doctype html>${html`
<html lang="fr"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · ${config.appName}</title>
<meta name="description" content="Rencontres sérieuses entre célibataires au Togo et dans la diaspora.">
<meta name="theme-color" content="#f3f7fb">
<link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/style.css">
<script src="/app.js" defer></script>
</head><body>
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
</body></html>`}`;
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

/** Un profil complet. `hidden` contient les champs du formulaire ; sans lui, on ne peut pas aimer. */
const fullProfile = ({ person, photos, answers, hidden, heading = 'h1', footer }) => {
  const title = html`${person.name}, ${ageOf(person.birthdate)} ans`;
  const more = photos.slice(1);
  const picture = (p) => p && html`<img class="more" src="/photos/${p.id}" alt="Autre photo de ${person.name}" loading="lazy">`;
  const inner = html`
  ${avatar(person, 'big')}
  <div class="read">
    ${heading === 'h1' ? html`<h1>${title}</h1>` : html`<h2 class="name">${title}</h2>`}
    <p class="meta">${person.city} · ${INTENTS[person.intent]} ${verified(person)}</p>
    ${person.bio && html`<p class="bio">${person.bio}</p>`}
    ${answers.map((a, i) => html`<section class="qa"><h3>${QUESTIONS[a.question]}</h3><p>${a.answer}</p>
      ${hidden && html`<button class="soft" name="question" value="${a.question}">J’aime cette réponse</button>`}</section>${picture(more[i])}`)}
    ${more.slice(answers.length).map(picture)}
    ${!person.bio && !answers.length && html`<p class="muted">${person.name} n’a pas encore répondu aux questions.</p>`}
  </div>
  ${footer}`;
  return hidden ? html`<form method="post" action="/swipe" class="person">${hidden}${inner}</form>` : html`<article class="person">${inner}</article>`;
};
const swipeFields = (person, back) => html`<input type="hidden" name="id" value="${person.id}">${back && html`<input type="hidden" name="back" value="${back}">`}`;
const swipeButtons = (person, note) => html`<div class="actions"><button class="btn ghost" name="kind" value="pass">Passer</button><button class="btn" name="kind" value="like">J’aime ${person.name}</button>${note}</div>`;

export const discover = ({ person, photos, answers, filters, likers, likesLeft, premium }) => html`
<h1 class="sr">Découvrir</h1>
<div class="tools">
<details class="filters"><summary>${filters.city || 'Toutes les villes'}, ${filters.min} à ${filters.max} ans</summary>
  <form method="get" action="/decouvrir">
    <label>Ville<select name="ville"><option value="">Toutes</option>${cityOptions(filters.city)}</select></label>
    <label>Âge minimum<input type="number" name="min" min="18" max="99" value="${filters.min}"></label>
    <label>Âge maximum<input type="number" name="max" min="18" max="99" value="${filters.max}"></label>
    <button class="btn small">Appliquer</button>
  </form></details>
${likers > 0 && html`<a class="strip" href="/likes">${likedBy(likers)}</a>`}</div>
${person ? fullProfile({
    person, photos, answers, heading: 'h2', hidden: swipeFields(person, filters.query),
    footer: swipeButtons(person, !premium && html`<small>${likesLeft} j’aime gratuit${likesLeft > 1 ? 's' : ''} disponible${likesLeft > 1 ? 's' : ''}</small>`),
  })
    : html`<div class="empty"><h2>Plus personne pour le moment</h2><p>Élargissez vos filtres ou revenez demain.</p><a class="btn small" href="/decouvrir">Enlever les filtres</a></div>`}`;

export const member = ({ person, photos, answers, match }) => html`
${fullProfile({
    person, photos, answers, hidden: !match && swipeFields(person),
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

export const likes = ({ people, premium, count }) => html`
<h1>Ils vous ont aimé</h1>
${count === 0 ? html`<div class="empty"><p>Personne pour le moment. Une présentation complète et une photo aident beaucoup.</p><a class="btn small" href="/profil">Compléter mon profil</a></div>`
    : premium ? html`<ul class="list">${people.map((p) => html`<li><a href="/membres/${p.id}">${avatar(p)}<span><b>${p.name}, ${ageOf(p.birthdate)} ans</b><small>${p.liked ? html`A aimé votre réponse à « ${QUESTIONS[p.liked]} »` : p.city}</small></span></a></li>`)}</ul>`
      : html`<div class="empty"><h2>${likedBy(count)}</h2><p>Avec Premium, voyez tout de suite de qui il s’agit. Sinon, vous les croiserez peut-être dans Découvrir.</p><a class="btn" href="/premium">Voir les offres</a></div>`}`;

export const matches = ({ items }) => html`
<h1>Messages</h1>
${items.length ? html`<ul class="list">${items.map((m) => html`<li><a href="/messages/${m.match_id}">${avatar(m)}
  <span><b>${m.name}</b><small class="ellipsis">${m.last_body || 'Vous vous êtes plu. Écrivez le premier message.'}</small></span>${m.unread > 0 && html`<b class="count">${m.unread}</b>`}</a></li>`)}</ul>`
    : html`<div class="empty"><h2>Aucune conversation</h2><p>Quand deux personnes s’aiment, leur conversation s’ouvre ici.</p><a class="btn small" href="/decouvrir">Découvrir des profils</a></div>`}`;

export const chat = ({ match, person, messages, liked, me }) => html`
<section class="chat">
  <header><a href="/messages" aria-label="Retour aux messages">←</a><a class="who" href="/membres/${person.id}">${avatar(person)}<b>${person.name}</b></a></header>
  <ol id="thread" data-match="${match.id}" data-last="${messages.at(-1)?.id ?? 0}" aria-live="polite">
    ${messages.length === 0 && html`<li class="hint matched"><h1>Vous vous êtes plu !</h1></li>`}
    ${liked.map((l) => html`<li class="hint quote"><small>${l.from_id === me ? `Vous avez aimé la réponse de ${person.name}` : `${person.name} a aimé votre réponse`}</small><b>${QUESTIONS[l.question]}</b><span>${l.answer}</span></li>`)}
    ${messages.length === 0 && html`<li class="hint">N’envoyez jamais d’argent à une personne que vous n’avez pas rencontrée.</li>`}
    ${messages.map((m) => html`<li class="${m.sender_id === me ? 'mine' : ''}"><p>${m.body}</p><time>${time(m.created_at)}</time></li>`)}
  </ol>
  <form method="post" action="/messages/${match.id}"><label class="sr" for="body">Votre message</label>
    <input id="body" name="body" required maxlength="1000" autocomplete="off" placeholder="Votre message" autofocus><button class="btn">Envoyer</button></form>
</section>`;

export const premium = ({ user, mode }) => html`
<h1>Premium</h1>
${user.premium_until > Date.now() && html`<p class="flash">Votre abonnement est actif jusqu’au ${day(user.premium_until)}.</p>`}
<ul class="perks"><li>J’aime illimités, au lieu de ${config.freeLikesPerDay} par jour</li><li>Voir qui vous a aimé</li></ul>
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

export const profile = ({ user, photos, answers }) => html`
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
  <button class="btn">Enregistrer</button></form>`}
<form method="post" action="/deconnexion" class="card"><h2>Compte</h2><p>${user.phone} · ${user.phone_verified_at ? 'numéro vérifié' : html`<a href="/verification">Vérifier mon numéro</a>`}</p><button class="btn ghost">Se déconnecter</button></form>
${user.role === 'member' && html`
<details class="danger"><summary>Supprimer mon compte</summary>
  <form method="post" action="/profil/supprimer" data-confirm="Supprimer définitivement votre compte ?">
    <p>Votre profil, vos photos et vos messages seront effacés définitivement.</p>
    <label>Mot de passe<input type="password" name="password" required autocomplete="current-password"></label>
    <button class="btn ghost small">Supprimer définitivement</button></form></details>`}`;

const statusForm = (u) => html`<form method="post" action="/admin/membres/${u.id}/statut">
  ${u.status === 'active'
    ? html`<button class="btn ghost small" name="status" value="suspended">Suspendre</button>`
    : html`<button class="btn small" name="status" value="active">Réactiver</button>`}</form>`;

export const admin = ({ stats, photos, reports, members }) => html`
<h1>Administration</h1>
<dl class="stats">${stats.map(([label, value]) => html`<div><dt>${label}</dt><dd>${value}</dd></div>`)}</dl>
<section><h2>Photos à vérifier</h2>
${photos.length ? html`<div class="photos">${photos.map((p) => html`<figure><img src="/photos/${p.id}" alt="Photo de ${p.name}"><figcaption>${p.name}</figcaption>
  <form method="post" action="/admin/photos/${p.id}"><button class="btn small" name="action" value="approve">Valider</button><button class="btn ghost small" name="action" value="reject">Refuser</button></form></figure>`)}</div>` : html`<p class="muted">Aucune photo en attente.</p>`}</section>
<section><h2>Signalements</h2>
${reports.length ? html`<ul class="rows">${reports.map((r) => html`<li><div><b>${r.name}</b> : ${REPORT_REASONS[r.reason]}<small>${r.details}</small><small>${time(r.created_at)}</small></div>
  ${statusForm({ id: r.reported_id, status: r.user_status })}<form method="post" action="/admin/signalements/${r.id}"><button class="btn small">Classer</button></form></li>`)}</ul>` : html`<p class="muted">Aucun signalement ouvert.</p>`}</section>
<section><h2>Derniers inscrits</h2><ul class="rows">${members.map((m) => html`<li><div><b>${m.name}</b>, ${ageOf(m.birthdate)} ans, ${m.city}<small>Inscrit le ${day(m.created_at)}</small></div>${statusForm(m)}</li>`)}</ul></section>`;

export const safety = () => html`<article class="prose"><h1>Conseils de sécurité</h1>
<h2>N’envoyez jamais d’argent</h2><p>Ni transfert Mobile Money, ni recharge, ni « frais de dossier ». Une personne qui en demande avant de vous rencontrer est presque toujours un escroc. Signalez-la depuis son profil.</p>
<h2>Premier rendez-vous</h2><p>Choisissez un lieu public et fréquenté, en journée. Dites à un proche où vous allez et avec qui, et gardez votre propre moyen de transport.</p>
<h2>Protégez-vous en ligne</h2><p>Ne donnez pas tout de suite votre adresse, votre lieu de travail ou vos photos intimes. Ne communiquez jamais un code reçu par SMS.</p>
<h2>En cas de danger</h2><p>Bloquez la personne et contactez la police ou la gendarmerie.</p></article>`;

export const privacy = () => html`<article class="prose"><h1>Vie privée</h1>
<h2>Ce que voient les autres membres</h2><p>Votre prénom ou pseudo, votre âge, votre ville, votre intention, votre présentation, vos réponses, vos photos validées et le fait que votre numéro est vérifié. Votre numéro, votre date de naissance et le genre que vous souhaitez rencontrer ne sont pas affichés.</p>
<h2>Ce que nous enregistrons</h2><p>Les informations de votre profil, vos j’aime, vos messages, vos signalements et vos paiements. Nous gardons la trace des codes envoyés par SMS pendant deux jours environ, pour éviter les abus. Votre mot de passe est enregistré sous une forme illisible. Les données de localisation contenues dans vos photos sont retirées à l’envoi.</p>
<h2>Qui y a accès</h2><p>L’équipe de modération voit les photos et les signalements. Nous n’utilisons aucun outil publicitaire ni de suivi.</p>
<h2>Supprimer vos données</h2><p>Vous pouvez supprimer votre compte à tout moment depuis la page Profil. Votre profil, vos photos et vos messages sont alors effacés. Les paiements sont conservés sans lien avec vous. Nos copies de sauvegarde sont remplacées au fur et à mesure : vos données peuvent y rester deux à trois semaines.</p></article>`;

export const message = (title, text) => html`<div class="empty"><h1>${title}</h1><p>${text}</p><a class="btn small" href="/">Retour à l’accueil</a></div>`;
