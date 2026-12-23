import crypto from 'node:crypto';
import { authenticateRequest, handleCors, parseJsonBody, sendJson } from '../../lib/auth.js';
import { PLANS } from '../../lib/plans.js';

export default async function handler(req, res) {
  if (handleCors(req, res)) return;

  const auth = await authenticateRequest(req, res);
  if (!auth) return;

  const { owner, supabase } = auth;

  if (req.method === 'GET') {
    const { data: payments } = await supabase
      .from('payments')
      .select('id, plan, billing_cycle, duration_days, base_amount, unique_amount, status, expires_at, paid_at, created_at')
      .eq('owner_tg_id', owner.tg_user_id)
      .order('created_at', { ascending: false })
      .limit(30);

    return sendJson(res, 200, {
      payments: payments || [],
      payment_card: process.env.PAYMENT_CARD || '',
      master_bot_username: (process.env.MASTER_BOT_USERNAME || 'BotHostUzBot').replace(/^@/, ''),
    });
  }

  if (req.method === 'POST') {
    const body = await parseJsonBody(req);
    const plan = String(body.plan || '').trim();
    const billingCycle = body.billing_cycle === 'yearly' ? 'yearly' : 'monthly';

    if (plan !== 'pro' && plan !== 'business') {
      return sendJson(res, 400, { error: "Noto'g'ri tarif tanlandi" });
    }

    const planConfig = PLANS[plan];
    const baseAmount = billingCycle === 'yearly' ? planConfig.yearlyPrice : planConfig.monthlyPrice;
    const durationDays = billingCycle === 'yearly' ? 365 : 30;
    const nowIso = new Date().toISOString();

    // Hozir band bo'lgan noyob summalarni tekshiramiz
    const { data: activePending } = await supabase
      .from('payments')
      .select('unique_amount')
      .eq('status', 'pending')
      .gt('expires_at', nowIso);

    const taken = new Set((activePending || []).map((p) => Number(p.unique_amount)));
    let uniqueAmount = baseAmount + crypto.randomInt(1, 100);
    for (let attempt = 0; attempt < 99; attempt += 1) {
      if (!taken.has(uniqueAmount)) break;
      uniqueAmount = baseAmount + crypto.randomInt(1, 100);
    }

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    const { data: payment, error } = await supabase
      .from('payments')
      .insert({
        owner_tg_id: owner.tg_user_id,
        plan,
        billing_cycle: billingCycle,
        duration_days: durationDays,
        base_amount: baseAmount,
        unique_amount: uniqueAmount,
        status: 'pending',
        expires_at: expiresAt,
      })
      .select('id, plan, billing_cycle, duration_days, base_amount, unique_amount, status, expires_at, created_at')
      .single();

    if (error || !payment) {
      return sendJson(res, 500, { error: "To'lov yaratishda xatolik yuz berdi" });
    }

    return sendJson(res, 201, {
      payment,
      payment_card: process.env.PAYMENT_CARD || '',
      master_bot_username: (process.env.MASTER_BOT_USERNAME || 'BotHostUzBot').replace(/^@/, ''),
      instructions:
        "Ko'rsatilgan aniq noyob summani kartaga o'tkazing. To'lov avtomatik tasdiqlanadi yoki chek rasmini asosiy botga yuboring.",
    });
  }

  return sendJson(res, 405, { error: "Qo'llab-quvvatlanmaydigan metod" });
}
