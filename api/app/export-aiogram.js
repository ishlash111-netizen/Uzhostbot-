import { authenticateRequest, handleCors, sendJson } from '../../lib/auth.js';
import { generateAiogramBotPy } from '../../lib/aiogramGen.js';

function getAppUrl(req) {
  const raw = String(process.env.APP_URL || '').trim();
  if (raw) {
    const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    return withScheme.replace(/\/+$/, '');
  }
  if (req?.headers) {
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    const proto = String(req.headers['x-forwarded-proto'] || 'https')
      .split(',')[0]
      .trim()
      .toLowerCase();
    const safeProto = proto === 'http' ? 'http' : 'https';
    if (host && /^[a-z0-9.-]+(:\d{1,5})?$/i.test(host)) {
      return `${safeProto}://${host}`;
    }
  }
  return 'https://bothost-uz-app.vercel.app';
}

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: "Faqat GET so'rov qabul qilinadi" });
  }

  const auth = await authenticateRequest(req, res);
  if (!auth) return;

  const { owner, supabase } = auth;
  const botId = String(req.query?.bot_id || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(botId)) {
    return sendJson(res, 400, { error: "Noto'g'ri bot identifikatori" });
  }

  let { data: bot, error } = await supabase
    .from('bots')
    .select('id, owner_tg_id, bot_username, bot_name, start_text, ai_enabled, ai_prompt')
    .eq('id', botId)
    .eq('owner_tg_id', owner.tg_user_id)
    .maybeSingle();

  if (error) {
    const fallback = await supabase
      .from('bots')
      .select('id, owner_tg_id, bot_username, bot_name, start_text')
      .eq('id', botId)
      .eq('owner_tg_id', owner.tg_user_id)
      .maybeSingle();
    bot = fallback.data ? { ...fallback.data, ai_enabled: false, ai_prompt: '' } : null;
  }

  if (!bot) {
    return sendJson(res, 404, { error: 'Bot topilmadi' });
  }

  const { data: buttons } = await supabase
    .from('buttons')
    .select('id, label, reply_text, sort_order')
    .eq('bot_id', bot.id)
    .order('sort_order', { ascending: true });

  const miniAppUrl = `${getAppUrl(req)}/b/${bot.id}`;
  const code = generateAiogramBotPy({
    botUsername: bot.bot_username,
    botName: bot.bot_name,
    startText: bot.start_text,
    buttons: buttons || [],
    aiEnabled: Boolean(bot.ai_enabled),
    aiPrompt: String(bot.ai_prompt || ''),
    miniAppUrl,
  });

  const safeFile = String(bot.bot_username || 'bot').replace(/[^a-zA-Z0-9_-]/g, '_');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/x-python; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${safeFile}_aiogram_bot.py"`);
  res.setHeader('Cache-Control', 'no-store');
  res.end(code);
}
