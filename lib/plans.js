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

export function formatCardNumber(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 20);
  if (!digits) return '';
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function getDefaultSettings() {
  return {
    payment_card: formatCardNumber(process.env.PAYMENT_CARD || '') || String(process.env.PAYMENT_CARD || '').trim(),
    card_holder: String(process.env.PAYMENT_CARD_HOLDER || '').trim(),
    pro_monthly_price: PLANS.pro.monthlyPrice,
    pro_yearly_price: PLANS.pro.yearlyPrice,
    business_monthly_price: PLANS.business.monthlyPrice,
    business_yearly_price: PLANS.business.yearlyPrice,
    updated_at: null,
    table_ready: true,
  };
}

function toSafePrice(value, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 1000 || num > 100000000) return fallback;
  return Math.round(num);
}

export function isMissingTableError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('app_settings') && (msg.includes('does not exist') || msg.includes('schema cache'))
  );
}

export async function getAppSettings(supabase) {
  const defaults = getDefaultSettings();
  if (!supabase) return defaults;

  try {
    const { data, error } = await supabase
      .from('app_settings')
      .select('payment_card, card_holder, pro_monthly_price, pro_yearly_price, business_monthly_price, business_yearly_price, updated_at')
      .eq('id', 'default')
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error)) {
        return { ...defaults, table_ready: false };
      }
      console.error('app_settings read error:', error);
      return defaults;
    }

    if (!data) {
      return defaults;
    }

    const dbCard = String(data.payment_card || '').trim();
    return {
      payment_card: dbCard || defaults.payment_card,
      card_holder: String(data.card_holder ?? defaults.card_holder).trim(),
      pro_monthly_price: toSafePrice(data.pro_monthly_price, defaults.pro_monthly_price),
      pro_yearly_price: toSafePrice(data.pro_yearly_price, defaults.pro_yearly_price),
      business_monthly_price: toSafePrice(data.business_monthly_price, defaults.business_monthly_price),
      business_yearly_price: toSafePrice(data.business_yearly_price, defaults.business_yearly_price),
      updated_at: data.updated_at || null,
      table_ready: true,
    };
  } catch (err) {
    console.error('app_settings unexpected error:', err);
    return defaults;
  }
}

export function mergePlansWithSettings(settings) {
  const s = settings || getDefaultSettings();
  const proMonthly = toSafePrice(s.pro_monthly_price, PLANS.pro.monthlyPrice);
  const proYearly = toSafePrice(s.pro_yearly_price, PLANS.pro.yearlyPrice);
  const bizMonthly = toSafePrice(s.business_monthly_price, PLANS.business.monthlyPrice);
  const bizYearly = toSafePrice(s.business_yearly_price, PLANS.business.yearlyPrice);

  const proDiscount = proMonthly > 0 ? Math.max(0, Math.round((1 - proYearly / (proMonthly * 12)) * 100)) : 0;
  const bizDiscount = bizMonthly > 0 ? Math.max(0, Math.round((1 - bizYearly / (bizMonthly * 12)) * 100)) : 0;

  return {
    free: { ...PLANS.free },
    pro: {
      ...PLANS.pro,
      monthlyPrice: proMonthly,
      yearlyPrice: proYearly,
      yearlyBadge: proDiscount > 0 ? `-${proDiscount}%` : undefined,
    },
    business: {
      ...PLANS.business,
      monthlyPrice: bizMonthly,
      yearlyPrice: bizYearly,
      yearlyBadge: bizDiscount > 0 ? `-${bizDiscount}%` : undefined,
    },
  };
}
