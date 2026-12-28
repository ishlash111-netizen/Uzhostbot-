import crypto from 'node:crypto';
import { authenticateRequest, handleCors, parseJsonBody, sendJson } from '../../lib/auth.js';
import { getAppSettings, mergePlansWithSettings } from '../../lib/plans.js';
import { getMasterBotUsername } from '../../lib/telegram.js';

async function expireStalePayments(supabase, nowIso) {
  await supabase
    .from('payments')
    .update({ status: 'expired' })
    .eq('status', 'pending')
    .lte('expires_at', nowIso);
}

export default async function handler(req, res) {
  if (handleCors(req, res)) return;

  const auth = await authenticateRequest(req, res);
  if (!auth) return;

  const { owner, supabase } = auth;
  const nowIso = new Date().toISOString();

  if (req.method === 'GET') {
    await expireStalePayments(supabase, nowIso);

    const paymentId = String(req.query?.id || '').trim();
    if (paymentId) {
      const { data: payment } = await supabase
        .from('payments')
        .select('id, plan, billing_cycle, duration_days, base_amount, unique_amount, status, receipt_file_id, expires_at, paid_at, created_at')
        .eq('id', paymentId)
        .eq('owner_tg_id', owner.tg_user_id)
        .maybeSingle();

      if (!payment) {
        return sendJson(res, 404, { error: "To'lov topilmadi" });
      }
      return sendJson(res, 200, { payment });
    }

    const [{ data: payments }, settings, masterBotUsername] = await Promise.all([
      supabase
        .from('payments')
        .select('id, plan, billing_cycle, duration_days, base_amount, unique_amount, status, receipt_file_id, expires_at, paid_at, created_at')
        .eq('owner_tg_id', owner.tg_user_id)
        .order('created_at', { ascending: false })
        .limit(30),
      getAppSettings(supabase),
      getMasterBotUsername(),
    ]);

    return sendJson(res, 200, {
      payments: payments || [],
      payment_card: settings.payment_card,
      card_holder: settings.card_holder,
      master_bot_username: masterBotUsername,
    });
  }

  if (req.method === 'POST') {
    const body = await parseJsonBody(req);

    if (body.action === 'cancel') {
      const paymentId = String(body.payment_id || '').trim();
      if (!paymentId) {
        return sendJson(res, 400, { error: "To'lov ID ko'rsatilmagan" });
      }
      const { data: cancelled } = await supabase
        .from('payments')
        .update({ status: 'expired' })
        .eq('id', paymentId)
        .eq('owner_tg_id', owner.tg_user_id)
        .eq('status', 'pending')
        .select('id, status')
        .maybeSingle();

      if (!cancelled) {
        return sendJson(res, 404, { error: "Kutilayotgan to'lov topilmadi" });
      }
      return sendJson(res, 200, { ok: true, payment: cancelled });
    }

    const plan = String(body.plan || '').trim();
    const billingCycle = body.billing_cycle === 'yearly' ? 'yearly' : 'monthly';

    if (plan !== 'pro' && plan !== 'business') {
      return sendJson(res, 400, { error: "Noto'g'ri tarif tanlandi" });
    }

    await expireStalePayments(supabase, nowIso);

    // Agar foydalanuvchida aynan shu tarif va davr uchun faol pending to'lov bo'lsa, o'shani qaytaramiz
    const { data: existingPending } = await supabase
      .from('payments')
      .select('id, plan, billing_cycle, duration_days, base_amount, unique_amount, status, receipt_file_id, expires_at, created_at')
      .eq('owner_tg_id', owner.tg_user_id)
      .eq('plan', plan)
      .eq('billing_cycle', billingCycle)
      .eq('status', 'pending')
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const [settings, masterBotUsername] = await Promise.all([
      getAppSettings(supabase),
      getMasterBotUsername(),
    ]);
    const dynamicPlans = mergePlansWithSettings(settings);

    if (existingPending) {
      return sendJson(res, 200, {
        payment: existingPending,
        reused: true,
        payment_card: settings.payment_card,
        card_holder: settings.card_holder,
        master_bot_username: masterBotUsername,
        instructions:
          "Ko'rsatilgan aniq noyob summani kartaga o'tkazing. To'lov SMS orqali avtomatik tasdiqlanadi yoki chek rasmini shu yerdan yuboring.",
      });
    }

    const planConfig = dynamicPlans[plan];
    const baseAmount = billingCycle === 'yearly' ? planConfig.yearlyPrice : planConfig.monthlyPrice;
    const durationDays = billingCycle === 'yearly' ? 365 : 30;

    // Hozir band bo'lgan noyob summalarni tekshiramiz (1..999 oralig'ida)
    const { data: activePending } = await supabase
      .from('payments')
      .select('unique_amount')
      .eq('status', 'pending')
      .gt('expires_at', nowIso);

    const taken = new Set((activePending || []).map((p) => Number(p.unique_amount)));
    let uniqueAmount = null;
    for (let attempt = 0; attempt < 150; attempt += 1) {
      const candidate = baseAmount + crypto.randomInt(1, 1000);
      if (!taken.has(candidate)) {
        uniqueAmount = candidate;
        break;
      }
    }

    if (uniqueAmount === null) {
      for (let offset = 1; offset < 1000; offset += 1) {
        if (!taken.has(baseAmount + offset)) {
          uniqueAmount = baseAmount + offset;
          break;
        }
      }
    }

    if (uniqueAmount === null) {
      return sendJson(res, 503, { error: "Hozircha bo'sh to'lov oynasi yo'q, birozdan so'ng urinib ko'ring." });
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
      .select('id, plan, billing_cycle, duration_days, base_amount, unique_amount, status, receipt_file_id, expires_at, created_at')
      .single();

    if (error || !payment) {
      return sendJson(res, 500, { error: "To'lov yaratishda xatolik yuz berdi" });
    }

    return sendJson(res, 201, {
      payment,
      payment_card: settings.payment_card,
      card_holder: settings.card_holder,
      master_bot_username: masterBotUsername,
      instructions:
        "Ko'rsatilgan aniq noyob summani kartaga o'tkazing. To'lov SMS orqali avtomatik tasdiqlanadi yoki chek rasmini shu yerdan yuboring.",
    });
  }

  return sendJson(res, 405, { error: "Qo'llab-quvvatlanmaydigan metod" });
}
