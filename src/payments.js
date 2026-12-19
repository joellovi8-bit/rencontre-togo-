import { randomBytes } from 'node:crypto';
import { PLANS } from './config.js';

export function createPayment(db, userId, planId, provider) {
  if (!Object.hasOwn(PLANS, planId)) return null;
  const reference = `RT-${randomBytes(8).toString('hex')}`;
  db.run(
    'INSERT INTO payments (user_id, reference, plan, amount, provider, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    userId, reference, planId, PLANS[planId].amount, provider, Date.now(),
  );
  return reference;
}

/**
 * Valide un paiement et prolonge l'abonnement. Un deuxième appel avec la même
 * référence ne fait rien : les opérateurs envoient parfois deux confirmations.
 * Le futur webhook Mobile Money doit vérifier la signature ET le montant,
 * puis appeler cette fonction.
 */
export function confirmPayment(db, reference) {
  return db.tx(() => {
    const now = Date.now();
    const payment = db.get("SELECT * FROM payments WHERE reference = ? AND status = 'pending'", reference);
    if (!payment || !payment.user_id) return false;
    db.run("UPDATE payments SET status = 'paid', paid_at = ? WHERE id = ?", now, payment.id);
    db.run(
      'UPDATE users SET premium_until = MAX(premium_until, ?) + ? WHERE id = ?',
      now, PLANS[payment.plan].days * 864e5, payment.user_id,
    );
    return true;
  });
}
