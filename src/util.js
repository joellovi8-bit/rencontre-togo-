/** Numéro au format international. Huit chiffres seuls = numéro togolais. */
export function normalizePhone(input) {
  let p = String(input ?? '').replace(/[\s().-]/g, '').replace(/^00/, '+');
  if (/^\d{8}$/.test(p)) p = `+228${p}`;
  if (/^228\d{8}$/.test(p)) p = `+${p}`;
  if (p.startsWith('+228') && !/^\+228\d{8}$/.test(p)) return null;
  return /^\+[1-9]\d{7,14}$/.test(p) ? p : null;
}

export function ageOf(birthdate, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthdate ?? '');
  if (!m) return null;
  const [y, mo, d] = m.slice(1).map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  let age = now.getUTCFullYear() - y;
  if (now.getUTCMonth() + 1 < mo || (now.getUTCMonth() + 1 === mo && now.getUTCDate() < d)) age -= 1;
  return age;
}

/** Date de naissance de quelqu'un qui a exactement `years` ans aujourd'hui. */
export function yearsAgo(years, now = new Date()) {
  return `${now.getUTCFullYear() - years}-${now.toISOString().slice(5, 10)}`;
}

/**
 * Vérifie qu'il s'agit d'un JPEG et retire ses métadonnées (EXIF, donc la
 * position GPS du téléphone). Renvoie null si le fichier est invalide.
 */
export function cleanJpeg(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 100 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  const out = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker === 0xff) { i += 1; continue; }
    const length = buf.readUInt16BE(i + 2);
    if (length < 2 || i + 2 + length > buf.length) return null;
    if (marker === 0xda) {
      // On s’arrête au dernier marqueur de fin d’image.
      const end = buf.lastIndexOf(Buffer.from([0xff, 0xd9]));
      if (end < i) return null;
      out.push(buf.subarray(i, end + 2));
      return Buffer.concat(out);
    }
    const metadata = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee) || marker === 0xfe;
    if (!metadata) out.push(buf.subarray(i, i + 2 + length));
    i += 2 + length;
  }
  return null;
}
