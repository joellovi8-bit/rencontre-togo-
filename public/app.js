document.addEventListener('submit', (e) => {
  const text = e.target.dataset.confirm;
  if (text && !confirm(text)) e.preventDefault();
});

// Photos : réduites sur le téléphone avant l'envoi, pour économiser les données.
const input = document.getElementById('photo');
input?.addEventListener('change', async () => {
  const file = input.files[0];
  const status = document.getElementById('photo-status');
  if (!file) return;
  status.textContent = 'Envoi en cours…';
  let problem = 'La photo n’a pas pu être envoyée. Essayez avec une autre image.';
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.8));
    const res = await fetch('/photos', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
    if (res.ok) {
      location.href = '/profil?info=photo';
      return;
    }
    problem = (await res.json()).error;
  } catch { /* image illisible ou réseau coupé : message par défaut */ }
  status.textContent = problem;
  input.value = '';
});

// Conversation : récupère les nouveaux messages tant que la page est visible.
const thread = document.getElementById('thread');
if (thread) {
  thread.scrollTop = thread.scrollHeight;
  let last = Number(thread.dataset.last);
  const poll = async () => {
    if (!document.hidden) {
      try {
        const res = await fetch(`/messages/${thread.dataset.match}/nouveaux?apres=${last}`);
        if (res.status === 404) return;
        for (const m of await res.json()) {
          last = m.id;
          const li = document.createElement('li');
          if (m.mine) li.className = 'mine';
          const p = document.createElement('p');
          p.textContent = m.body;
          const t = document.createElement('time');
          t.textContent = new Date(m.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lome' });
          li.append(p, t);
          thread.append(li);
          thread.scrollTop = thread.scrollHeight;
        }
      } catch { /* réseau coupé : on réessaie au prochain tour */ }
    }
    setTimeout(poll, 4000);
  };
  setTimeout(poll, 4000);
}
