import { getSupabase } from '../lib/supabase.js';
import { safeEqual } from '../lib/crypto.js';
import { getAdminTgIds, parseJsonBody, sendJson } from '../lib/auth.js';
import { calculateExtendedExpiry, formatMoney, getPlanConfig } from '../lib/plans.js';
import { escapeHtml, sendBotSticker, sendMasterMessage } from '../lib/telegram.js';

function extractAmountFromSms(smsText) {
  if (!smsText) return null;
  const cleaned = String(smsText);
  // Masalan: "+20 042.00 UZS", "20042 so'm", "59,017.00 so'm", "20 042 UZS"
  const currencyMatch = cleaned.match(/([0-9][0-9\s,.]{2,15})\s*(?:UZS|uzs|so['‘’`]?m|sum|сум)/i);
  if (currencyMatch) {
    const digits = currencyMatch[1].replace(/[.,]\d{2}$/, '').replace(/[^\d]/g, '');
    const value = Number(digits);
    if (Number.isFinite(value) && value >= 1000) return value;
  }
  const fallbackMatch = cleaned.match(/\+\s*([0-9][0-9\s,.]{3,12})/);
  if (fallbackMatch) {
    const digits = fallbackMatch[1].replace(/[.,]\d{2}$/, '').replace(/[^\d]/g, '');
    const value = Number(digits);
    if (Number.isFinite(value) && value >= 1000) return value;
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: "Faqat POST so'rov qabul qilinadi" });
  }

  const expectedSecret = process.env.SMS_SECRET;
  const receivedSecret = req.headers['x-sms-secret'];
  if (!expectedSecret || !safeEqual(String(receivedSecret || ''), expectedSecret)) {
    return sendJson(res, 401, { error: "Ruxsat yo'q" });
  }

  const body = await parseJsonBody(req);
  const sender = String(body.sender || body.from || '').trim().toLowerCase();
  const smsText = String(body.message || body.text || body.body || '').trim();

  if (!smsText) {
    return sendJson(res, 400, { error: 'SMS matni bo‘sh' });
  }

  const allowedList = String(process.env.ALLOWED_SMS_SENDERS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  if (allowedList.length > 0 && sender) {
    const isAllowed = allowedList.some((allowed) => sender.includes(allowed));
    if (!isAllowed) {
      return sendJson(res, 200, { ok: false, ignored: true, reason: "Yuboruvchi ro'yxatda yo'q" });
    }
  }

  const amount = extractAmountFromSms(smsText);
  if (!amount) {
    return sendJson(res, 200, { ok: false, ignored: true, reason: 'Summa ajratilmadi' });
  }

  const supabase = getSupabase();
  const nowIso = new Date().toISOString();

  const { data: payment, error } = await supabase
    .from('payments')
    .select('*')
    .eq('status', 'pending')
    .eq('unique_amount', amount)
    .gt('expires_at', nowIso)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !payment) {
    return sendJson(res, 200, { ok: false, matched: false, amount });
  }

  const { data: owner } = await supabase
    .from('owners')
    .select('tg_user_id, full_name, username, plan_expires_at')
    .eq('tg_user_id', payment.owner_tg_id)
    .maybeSingle();

  const newExpiry = calculateExtendedExpiry(owner?.plan_expires_at, payment.duration_days);

  const { data: updatedPayment } = await supabase
    .from('payments')
    .update({
      status: 'paid',
      confirmed_by: 'sms_auto',
      paid_at: nowIso,
    })
    .eq('id', payment.id)
    .eq('status', 'pending')
    .select('*')
    .maybeSingle();

  if (!updatedPayment) {
    return sendJson(res, 200, { ok: false, reason: "To'lov allaqachon qayta ishlangan" });
  }

  await supabase
    .from('owners')
    .update({
      plan: payment.plan,
      plan_expires_at: newExpiry,
    })
    .eq('tg_user_id', payment.owner_tg_id);

  const planCfg = getPlanConfig(payment.plan);
  const expiryStr = new Date(newExpiry).toLocaleDateString('uz-UZ');

  const masterToken = String(process.env.MASTER_BOT_TOKEN || '').trim();
  if (masterToken) {
    await sendBotSticker(masterToken, payment.owner_tg_id, 'success');
  }

  await sendMasterMessage(
    payment.owner_tg_id,
    [
      "🎉 <b>To'lovingiz avtomatik tasdiqlandi!</b>",
      "",
      `💎 Tarif: <b>${escapeHtml(planCfg.name)}</b>`,
      `💰 Summa: <b>${escapeHtml(formatMoney(payment.unique_amount))}</b>`,
      `📅 Amal qilish muddati: <b>${escapeHtml(expiryStr)}</b>`,
      "",
      "🚀 Barcha imkoniyatlar ochildi, marhamat foydalaning!",
    ].join('\n')
  );

  const adminIds = getAdminTgIds();
  if (adminIds.length > 0) {
    const adminText = [
      "⚡ <b>Avto-tasdiq (SMS)</b>",
      `👤 Foydalanuvchi: <b>${escapeHtml(owner?.full_name || payment.owner_tg_id)}</b>`,
      `💎 Tarif: <b>${escapeHtml(planCfg.name)}</b>`,
      `💰 Summa: <b>${escapeHtml(formatMoney(payment.unique_amount))}</b>`,
    ].join('\n');
    await Promise.allSettled(adminIds.map((aid) => sendMasterMessage(aid, adminText)));
  }

  return sendJson(res, 200, { ok: true, matched: true, payment_id: payment.id });
}
