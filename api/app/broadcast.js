import { authenticateRequest, handleCors, parseJsonBody, sendJson } from '../../lib/auth.js';
import { decryptToken } from '../../lib/crypto.js';
import { getEffectivePlan } from '../../lib/plans.js';
import { escapeHtml, sendMessage } from '../../lib/telegram.js';

const BATCH_SIZE = 20;

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: "Faqat POST so'rov qabul qilinadi" });
  }

  const auth = await authenticateRequest(req, res);
  if (!auth) return;

  const { owner, supabase } = auth;
  const effective = getEffectivePlan(owner);
  if (effective.isExpired) {
    return sendJson(res, 403, { error: 'Sinov muddati tugadi, Pro tarifini tanlang' });
  }

  if (effective.config.broadcastCooldownMs > 0 && owner.last_broadcast_at) {
    const elapsed = Date.now() - new Date(owner.last_broadcast_at).getTime();
    if (elapsed < effective.config.broadcastCooldownMs) {
      const daysLeft = Math.ceil(
        (effective.config.broadcastCooldownMs - elapsed) / (24 * 60 * 60 * 1000)
      );
      return sendJson(res, 429, {
        error: `Free tarifida rassilka haftasiga 1 marta. Keyingi rassilka: ${daysLeft} kundan so'ng.`,
      });
    }
  }

  const body = await parseJsonBody(req);
  const botId = String(body.bot_id || '').trim();
  const messageText = String(body.text || '').trim().slice(0, 3500);

  if (!botId || !messageText) {
    return sendJson(res, 400, { error: 'Bot va xabar matnini kiriting' });
  }

  const { data: bot } = await supabase
    .from('bots')
    .select('id, owner_tg_id, encrypted_token, bot_username')
    .eq('id', botId)
    .eq('owner_tg_id', owner.tg_user_id)
    .maybeSingle();

  if (!bot) {
    return sendJson(res, 404, { error: 'Bot topilmadi' });
  }

  let botToken;
  try {
    botToken = decryptToken(bot.encrypted_token);
  } catch {
    return sendJson(res, 500, { error: "Bot tokenini ochib bo'lmadi" });
  }

  const { data: users } = await supabase
    .from('bot_users')
    .select('id, tg_user_id')
    .eq('bot_id', bot.id)
    .eq('is_blocked', false);

  const recipients = users || [];
  let sent = 0;
  let blocked = 0;
  let failed = 0;

  const masterUsername = (process.env.MASTER_BOT_USERNAME || 'BotHostUzBot').replace(/^@/, '');
  const formattedText = effective.config.showBranding
    ? `${escapeHtml(messageText)}\n\n<i>Yaratilgan: @${escapeHtml(masterUsername)}</i>`
    : escapeHtml(messageText);

  for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
    const batch = recipients.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async (u) => {
        const result = await sendMessage(botToken, u.tg_user_id, formattedText);
        if (result.ok) {
          return { status: 'sent' };
        }
        if (result.error_code === 403 || result.status === 403) {
          await supabase
            .from('bot_users')
            .update({ is_blocked: true })
            .eq('id', u.id);
          return { status: 'blocked' };
        }
        return { status: 'failed' };
      })
    );

    for (const r of results) {
      if (r.status === 'fulfilled') {
        if (r.value.status === 'sent') sent += 1;
        else if (r.value.status === 'blocked') blocked += 1;
        else failed += 1;
      } else {
        failed += 1;
      }
    }
  }

  await supabase
    .from('owners')
    .update({ last_broadcast_at: new Date().toISOString() })
    .eq('tg_user_id', owner.tg_user_id);

  return sendJson(res, 200, {
    ok: true,
    total: recipients.length,
    sent,
    blocked,
    failed,
  });
}
