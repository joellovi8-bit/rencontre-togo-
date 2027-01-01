document.addEventListener('submit', (e) => {
  const text = e.target.dataset.confirm;
  if (text && !confirm(text)) e.preventDefault();
});

/** Réduit une photo sur le téléphone avant l'envoi, pour économiser les données. */
async function shrink(file) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.8));
}

/** Envoie la photo choisie dans `input` vers `url`, puis appelle `ok`. */
function photoUpload(input, status, url, ok) {
  input?.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    status.textContent = 'Envoi en cours…';
    let problem = 'La photo n’a pas pu être envoyée. Essayez avec une autre image.';
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: await shrink(file) });
      if (res.ok) return ok();
      problem = (await res.json()).error;
    } catch { /* image illisible ou réseau coupé : message par défaut */ }
    status.textContent = problem;
    input.value = '';
  });
}

photoUpload(document.getElementById('photo'), document.getElementById('photo-status'), '/photos', () => {
  location.href = '/profil?info=photo';
});

// Découvrir : faire glisser la photo à droite pour aimer, à gauche pour passer.
const card = document.querySelector('.person.swipe');
const photo = card?.querySelector('.photo');
if (photo) {
  const stamp = photo.querySelector('.stamp');
  let start = null;
  let dx = 0;
  const move = (x) => {
    dx = x;
    photo.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
    stamp.className = `stamp ${dx > 0 ? 'like' : 'pass'}`;
    stamp.style.opacity = Math.min(1, Math.abs(dx) / 90);
  };
  photo.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    dx = 0;
  });
  photo.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id) return;
    const x = e.clientX - start.x;
    // Un geste surtout vertical, c'est quelqu'un qui fait défiler la page.
    if (!photo.classList.contains('dragging')) {
      if (Math.abs(x) < 8 || Math.abs(x) < Math.abs(e.clientY - start.y)) return;
      photo.classList.add('dragging');
      try { photo.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
    }
    move(x);
  });
  const end = () => {
    if (!start) return;
    start = null;
    if (!photo.classList.contains('dragging')) return;
    photo.classList.remove('dragging');
    const limit = Math.min(120, photo.offsetWidth / 4);
    if (Math.abs(dx) < limit) {
      photo.classList.add('back');
      photo.style.transform = '';
      stamp.style.opacity = 0;
      setTimeout(() => photo.classList.remove('back'), 250);
      return;
    }
    const kind = dx > 0 ? 'like' : 'pass';
    photo.classList.add('leaving');
    photo.style.transform = `translateX(${Math.sign(dx) * innerWidth}px) rotate(${Math.sign(dx) * 25}deg)`;
    photo.style.opacity = 0;
    setTimeout(() => card.requestSubmit(card.querySelector(`.actions [name=kind][value=${kind}]`)), 200);
  };
  photo.addEventListener('pointerup', end);
  photo.addEventListener('pointercancel', () => { dx = 0; end(); });
  // Les flèches du clavier font la même chose, pour ceux qui n'utilisent pas la souris.
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, select, textarea, summary') || e.altKey || e.ctrlKey || e.metaKey) return;
    const kind = { ArrowRight: 'like', ArrowLeft: 'pass' }[e.key];
    if (kind) card.requestSubmit(card.querySelector(`.actions [name=kind][value=${kind}]`));
  });
}

// Conversation : récupère les nouveaux messages tant que la page est visible.
const thread = document.getElementById('thread');
if (thread) {
  const seenNote = document.getElementById('seen');
  thread.scrollTop = thread.scrollHeight;
  let last = Number(thread.dataset.last);
  const showSeen = (seen) => {
    const mine = [...thread.querySelectorAll('li.mine')].at(-1);
    seenNote.hidden = !mine || Number(mine.dataset.id) > seen;
  };
  const time = (at) => new Date(at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lome' });
  const poll = async () => {
    if (!document.hidden) {
      try {
        const res = await fetch(`/messages/${thread.dataset.match}/nouveaux?apres=${last}`);
        if (res.status === 404) return;
        const { messages, seen } = await res.json();
        for (const m of messages) {
          last = m.id;
          const li = document.createElement('li');
          li.dataset.id = m.id;
          if (m.mine) li.className = 'mine';
          if (m.image) {
            const img = document.createElement('img');
            img.className = 'sent';
            img.src = m.image;
            img.alt = 'Photo envoyée';
            img.addEventListener('load', () => { thread.scrollTop = thread.scrollHeight; });
            li.append(img);
          } else {
            const p = document.createElement('p');
            p.textContent = m.body;
            li.append(p);
          }
          const t = document.createElement('time');
          t.textContent = time(m.at);
          li.append(t);
          if (!m.mine) {
            const flag = document.createElement('a');
            flag.className = 'flag';
            flag.href = `/messages/${thread.dataset.match}/signaler/${m.id}`;
            flag.textContent = 'Signaler';
            li.append(flag);
          }
          thread.append(li);
          thread.scrollTop = thread.scrollHeight;
        }
        showSeen(seen ?? 0);
      } catch { /* réseau coupé : on réessaie au prochain tour */ }
    }
    setTimeout(poll, 4000);
  };
  setTimeout(poll, 4000);
  const chatPhoto = document.getElementById('chat-photo');
  photoUpload(chatPhoto, document.getElementById('chat-status'), `/messages/${chatPhoto?.dataset.match}/photos`, () => {
    location.reload();
  });
}

// Application installable et notifications.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

const installButton = document.getElementById('install');
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  if (installButton) installButton.hidden = false;
});
installButton?.addEventListener('click', async () => {
  installButton.hidden = true;
  await installPrompt?.prompt();
  installPrompt = null;
});

const notifButton = document.getElementById('notif');
if (notifButton && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) {
  const status = document.getElementById('notif-status');
  const key = Uint8Array.from(atob(notifButton.dataset.key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const refresh = async () => {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    notifButton.hidden = false;
    notifButton.textContent = sub ? 'Désactiver les notifications' : 'Activer les notifications';
    notifButton.classList.toggle('ghost', Boolean(sub));
    if (Notification.permission === 'denied') {
      notifButton.hidden = true;
      status.textContent = 'Les notifications sont bloquées dans les réglages de votre navigateur pour ce site.';
    } else if (sub) status.textContent = 'Les notifications sont activées sur cet appareil.';
    return sub;
  };
  refresh();
  notifButton.addEventListener('click', async () => {
    notifButton.disabled = true;
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await post('/notifications/retirer', { endpoint: sub.endpoint });
        await sub.unsubscribe();
        status.textContent = 'Les notifications sont désactivées sur cet appareil.';
      } else if (await Notification.requestPermission() === 'granted') {
        const fresh = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        const res = await post('/notifications', fresh.toJSON());
        if (!res.ok) {
          await fresh.unsubscribe();
          throw new Error();
        }
      }
    } catch {
      status.textContent = 'Les notifications n’ont pas pu être activées sur ce navigateur.';
    }
    notifButton.disabled = false;
    await refresh();
  });
}
