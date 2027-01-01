// Courbe du tableau de bord : lecture jour par jour, à la souris, au doigt ou au clavier.
const figure = document.querySelector('.chart');
if (figure) {
  const points = JSON.parse(figure.dataset.points);
  const plot = figure.querySelector('.plot');
  const [cross, dot, tip] = ['.cross', '.point', '.tip'].map((s) => plot.querySelector(s));
  let index = points.length - 1;
  const show = (i) => {
    index = Math.max(0, Math.min(points.length - 1, i));
    const [day, value, y] = points[index];
    const x = (index / (points.length - 1)) * 100;
    const strong = document.createElement('b');
    strong.textContent = value;
    tip.replaceChildren(strong, day);
    for (const el of [cross, dot, tip]) el.hidden = false;
    cross.style.left = `${x}%`;
    dot.style.left = `${x}%`;
    dot.style.top = `${y}%`;
    // L'étiquette reste dans le cadre, et passe en bas quand la courbe est en haut.
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.max(half, Math.min(plot.offsetWidth - half, (x / 100) * plot.offsetWidth))}px`;
    tip.style.top = y < 35 ? 'auto' : '0';
    tip.style.bottom = y < 35 ? '.5rem' : 'auto';
  };
  const hide = () => { for (const el of [cross, dot, tip]) el.hidden = true; };
  const follow = (e) => {
    const box = plot.getBoundingClientRect();
    show(Math.round(((e.clientX - box.left) / box.width) * (points.length - 1)));
  };
  plot.addEventListener('pointermove', follow);
  plot.addEventListener('pointerdown', follow);
  plot.addEventListener('pointerleave', hide);
  plot.addEventListener('focus', () => show(index));
  plot.addEventListener('blur', hide);
  plot.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    show(index + step);
  });
}

// Sur téléphone, le menu défile : la page ouverte doit rester visible.
const current = document.querySelector('.a-menu [aria-current]');
if (current) current.parentElement.scrollLeft = current.offsetLeft - 60;
