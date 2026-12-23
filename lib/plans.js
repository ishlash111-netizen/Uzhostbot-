export const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    label: 'Sinov tarifi',
    monthlyPrice: 0,
    yearlyPrice: 0,
    trialDays: 7,
    maxBots: 1,
    maxButtons: 5,
    showBranding: true,
    broadcastCooldownMs: 7 * 24 * 60 * 60 * 1000, // haftasiga 1 marta
    prioritySupport: false,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    label: 'Mashhur',
    monthlyPrice: 20000,
    yearlyPrice: 199000,
    yearlyBadge: '-17% • 2 oy bepul',
    maxBots: 5,
    maxButtons: 30,
    showBranding: false,
    broadcastCooldownMs: 0,
    prioritySupport: false,
  },
  business: {
    id: 'business',
    name: 'Biznes',
    label: 'Katta loyihalar uchun',
    monthlyPrice: 59000,
    yearlyPrice: 590000,
    yearlyBadge: '2 oy bepul',
    maxBots: 15,
    maxButtons: 100,
    showBranding: false,
    broadcastCooldownMs: 0,
    prioritySupport: true,
  },
};

export function getPlanConfig(planId) {
  return PLANS[planId] || PLANS.free;
}

export function isPlanActive(owner) {
  if (!owner || owner.is_banned || !owner.is_registered) return false;
  if (!owner.plan_expires_at) return false;
  return new Date(owner.plan_expires_at).getTime() > Date.now();
}

export function getEffectivePlan(owner) {
  if (!isPlanActive(owner)) {
    return {
      plan: 'free',
      config: PLANS.free,
      isExpired: Boolean(owner?.is_registered),
      daysLeft: 0,
    };
  }
  const expiresMs = new Date(owner.plan_expires_at).getTime();
  const daysLeft = Math.max(0, Math.ceil((expiresMs - Date.now()) / (24 * 60 * 60 * 1000)));
  const plan = PLANS[owner.plan] ? owner.plan : 'free';
  return {
    plan,
    config: PLANS[plan],
    isExpired: false,
    daysLeft,
  };
}

export function calculateExtendedExpiry(currentExpiresAt, durationDays) {
  const now = Date.now();
  const existing = currentExpiresAt ? new Date(currentExpiresAt).getTime() : 0;
  const base = existing > now ? existing : now;
  return new Date(base + durationDays * 24 * 60 * 60 * 1000).toISOString();
}

export function formatMoney(amount) {
  return `${Number(amount || 0).toLocaleString('uz-UZ').replace(/,/g, ' ')} so'm`;
}
