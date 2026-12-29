import { authenticateRequest, handleCors, parseJsonBody, sendJson } from '../../lib/auth.js';
import { getEffectivePlan } from '../../lib/plans.js';
import { generateBotConfig, isGroqConfigured } from '../../lib/groq.js';

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: "Faqat POST so'rov qabul qilinadi" });
  }

  const auth = await authenticateRequest(req, res);
  if (!auth) return;

  const { owner, supabase } = auth;
  if (!isGroqConfigured()) {
    return sendJson(res, 503, { error: "GROQ_API_KEY hali Vercelda sozlanmagan." });
  }

  const effective = getEffectivePlan(owner);
  if (effective.isExpired) {
    return sendJson(res, 403, { error: "Obuna muddati tugagan. AI sozlash uchun tarifni yangilang." });
  }

  const body = await parseJsonBody(req);
  const botId = String(body.bot_id || '').trim();
  const description = String(body.description || '').trim();

  if (!botId || !description) {
    return sendJson(res, 400, { error: "Bot ID va biznes tavsifini kiriting." });
  }

  const { data: bot } = await supabase
    .from('bots')
    .select('id, owner_tg_id, bot_username')
    .eq('id', botId)
    .eq('owner_tg_id', owner.tg_user_id)
    .maybeSingle();

  if (!bot) {
    return sendJson(res, 404, { error: 'Bot topilmadi' });
  }

  let cfg;
  try {
    cfg = await generateBotConfig(description);
  } catch (err) {
    return sendJson(res, 502, {
      error: err instanceof Error ? err.message : 'Groq AI bilan bog‘lanib bo‘lmadi',
    });
  }

  // Update bot with start_text and (if migration applied) ai_prompt + ai_enabled
  const { error: aiUpdateErr } = await supabase
    .from('bots')
    .update({
      start_text: cfg.start_text,
      ai_prompt: cfg.ai_prompt,
      ai_enabled: true,
    })
    .eq('id', bot.id)
    .eq('owner_tg_id', owner.tg_user_id);

  let aiColumnsReady = !aiUpdateErr;
  if (aiUpdateErr) {
    // Fallback if SQL migration not run yet: still save start_text + buttons!
    await supabase
      .from('bots')
      .update({ start_text: cfg.start_text })
      .eq('id', bot.id)
      .eq('owner_tg_id', owner.tg_user_id);
  }

  const allowedBtns = cfg.buttons.slice(0, effective.config.maxButtons);
  if (allowedBtns.length > 0) {
    await supabase.from('buttons').delete().eq('bot_id', bot.id);
    await supabase.from('buttons').insert(
      allowedBtns.map((b, i) => ({
        bot_id: bot.id,
        label: b.label,
        reply_text: b.reply_text,
        sort_order: i,
      }))
    );
  }

  return sendJson(res, 200, {
    ok: true,
    ai_columns_ready: aiColumnsReady,
    start_text: cfg.start_text,
    ai_prompt: cfg.ai_prompt,
    ai_enabled: aiColumnsReady,
    buttons_count: allowedBtns.length,
  });
}
