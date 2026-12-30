const TG_API_BASE = 'https://api.telegram.org';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export async function callTelegram(token, method, payload = {}) {
  const cleanToken = String(token || '').trim();
  const response = await fetch(`${TG_API_BASE}/bot${cleanToken}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(`Telegram javobi o'qilmadi (${response.status})`);
  }

  if (!data?.ok) {
    console.error(`Telegram API error [${method}]:`, data?.error_code, data?.description);
  }

  return { status: response.status, ...data };
}

export async function sendMessage(token, chatId, text, extra = {}) {
  return callTelegram(token, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...extra,
  });
}

export async function sendMasterMessage(chatId, text, extra = {}) {
  const token = String(process.env.MASTER_BOT_TOKEN || '').trim();
  if (!token) return { ok: false, description: 'MASTER_BOT_TOKEN yoq' };
  return sendMessage(token, chatId, text, extra);
}

export async function sendPhoto(token, chatId, photoFileId, caption, extra = {}) {
  return callTelegram(token, 'sendPhoto', {
    chat_id: chatId,
    photo: photoFileId,
    caption,
    parse_mode: 'HTML',
    ...extra,
  });
}

function sanitizeTelegramFilename(fileName, fallback = 'file.bin') {
  const cleaned = String(fileName || fallback)
    .trim()
    .replace(/[\r\n"\\/]+/g, '_')
    .replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || fallback;
}

export async function sendDocumentBuffer(token, chatId, buffer, fileName, mimeType, caption) {
  return sendMediaBuffer(
    token,
    chatId,
    'sendDocument',
    'document',
    buffer,
    fileName || 'bot_file.py',
    mimeType || 'application/octet-stream',
    caption
  );
}

export async function sendMediaBuffer(
  token,
  chatId,
  method,
  fieldName,
  buffer,
  fileName,
  mimeType,
  caption,
  extra = {}
) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (caption) {
    form.append('caption', caption);
    form.append('parse_mode', 'HTML');
  }
  if (extra.reply_markup) {
    form.append('reply_markup', JSON.stringify(extra.reply_markup));
  }
  const safeName = sanitizeTelegramFilename(fileName, `${fieldName}.bin`);
  const blob = new Blob([buffer], { type: mimeType || 'application/octet-stream' });
  form.append(fieldName, blob, safeName);

  const cleanToken = String(token || '').trim();
  const response = await fetch(`${TG_API_BASE}/bot${cleanToken}/${method}`, {
    method: 'POST',
    body: form,
  });

  let data;
  try {
    data = await response.json();
  } catch {
    return {
      ok: false,
      status: response.status,
      description: `Telegram javobi o'qilmadi (${response.status})`,
    };
  }
  if (!data?.ok) {
    console.error(`Telegram API error [${method}]:`, data?.error_code, data?.description);
  }
  return { status: response.status, ...data };
}

export async function sendMediaById(token, chatId, method, fieldName, fileId, caption, extra = {}) {
  const payload = {
    chat_id: chatId,
    [fieldName]: fileId,
    ...extra,
  };
  if (caption) {
    payload.caption = caption;
    payload.parse_mode = 'HTML';
  }
  return callTelegram(token, method, payload);
}

export async function copyMessage(token, toChatId, fromChatId, messageId, extra = {}) {
  return callTelegram(token, 'copyMessage', {
    chat_id: toChatId,
    from_chat_id: fromChatId,
    message_id: messageId,
    ...extra,
  });
}

export async function getMe(token) {
  return callTelegram(token, 'getMe');
}

let cachedMasterUsername = '';
let cachedMasterUsernameAt = 0;
const MASTER_USERNAME_TTL_MS = 6 * 60 * 60 * 1000;

export function normalizeBotUsername(raw) {
  return String(raw || '')
    .trim()
    .replace(/^https?:\/\/t\.me\//i, '')
    .replace(/^t\.me\//i, '')
    .replace(/[/?#].*$/, '')
    .replace(/^@+/, '')
    .trim();
}

export async function getMasterBotUsername() {
  const now = Date.now();
  if (cachedMasterUsername && now - cachedMasterUsernameAt < MASTER_USERNAME_TTL_MS) {
    return cachedMasterUsername;
  }

  const token = String(process.env.MASTER_BOT_TOKEN || '').trim();
  if (token) {
    try {
      const meRes = await getMe(token);
      const liveUsername = normalizeBotUsername(meRes?.result?.username);
      if (meRes?.ok && liveUsername) {
        cachedMasterUsername = liveUsername;
        cachedMasterUsernameAt = now;
        return liveUsername;
      }
    } catch {
      // fall through to env fallback
    }
  }

  const envUsername = normalizeBotUsername(process.env.MASTER_BOT_USERNAME);
  if (envUsername) return envUsername;

  return '';
}

export async function setWebhook(token, url, secretToken) {
  return callTelegram(token, 'setWebhook', {
    url,
    secret_token: secretToken,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: true,
  });
}

export async function deleteWebhook(token) {
  return callTelegram(token, 'deleteWebhook', {
    drop_pending_updates: true,
  });
}

export async function answerCallbackQuery(token, callbackQueryId, text, showAlert = false) {
  return callTelegram(token, 'answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    text,
    show_alert: showAlert,
  });
}

export async function editMessageCaption(token, chatId, messageId, caption, extra = {}) {
  return callTelegram(token, 'editMessageCaption', {
    chat_id: chatId,
    message_id: messageId,
    caption,
    parse_mode: 'HTML',
    ...extra,
  });
}

export async function editMessageText(token, chatId, messageId, text, extra = {}) {
  return callTelegram(token, 'editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'HTML',
    ...extra,
  });
}

export async function sendSticker(token, chatId, sticker, extra = {}) {
  return callTelegram(token, 'sendSticker', {
    chat_id: chatId,
    sticker,
    ...extra,
  });
}

export async function sendPhotoBuffer(token, chatId, buffer, fileName, mimeType, caption, extra = {}) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (caption) {
    form.append('caption', caption);
    form.append('parse_mode', 'HTML');
  }
  if (extra.reply_markup) {
    form.append('reply_markup', JSON.stringify(extra.reply_markup));
  }
  const safeName = String(fileName || 'receipt.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
  const blob = new Blob([buffer], { type: mimeType || 'image/jpeg' });
  form.append('photo', blob, safeName);

  const cleanToken = String(token || '').trim();
  const response = await fetch(`${TG_API_BASE}/bot${cleanToken}/sendPhoto`, {
    method: 'POST',
    body: form,
  });

  const data = await response.json();
  return { status: response.status, ...data };
}

export async function getFile(token, fileId) {
  return callTelegram(token, 'getFile', { file_id: fileId });
}

const STICKER_EMOJI_MAP = {
  welcome: ['👋', '🚀', '✨', '🤖'],
  success: ['🎉', '🥳', '✅', '🔥'],
  payment: ['💳', '💎', '💰', '⚡'],
  admin: ['🛡️', '⚡', '👑', '⚙️'],
  warning: ['⚠️', '❌', '⏳'],
};

let cachedStickerMap = null;
let cachedStickerFetchedAt = 0;

async function resolveStickerFileId(token, kind) {
  const envKey = `STICKER_${String(kind || 'welcome').toUpperCase()}`;
  const fromEnv = String(process.env[envKey] || '').trim();
  if (fromEnv) return fromEnv;

  const now = Date.now();
  if (cachedStickerMap && now - cachedStickerFetchedAt < 6 * 60 * 60 * 1000) {
    return cachedStickerMap[kind] || cachedStickerMap.fallback || null;
  }

  try {
    const res = await callTelegram(token, 'getStickerSet', { name: 'AnimatedEmojies' });
    if (res?.ok && Array.isArray(res.result?.stickers) && res.result.stickers.length > 0) {
      const stickers = res.result.stickers;
      const map = { fallback: stickers[0].file_id };
      for (const [k, emojis] of Object.entries(STICKER_EMOJI_MAP)) {
        const found = stickers.find((s) => s.emoji && emojis.includes(s.emoji));
        if (found) map[k] = found.file_id;
      }
      cachedStickerMap = map;
      cachedStickerFetchedAt = now;
      return map[kind] || map.fallback;
    }
  } catch {
    // ignore sticker lookup errors
  }
  return null;
}

export async function sendBotSticker(token, chatId, kind = 'welcome') {
  try {
    const fileId = await resolveStickerFileId(token, kind);
    if (!fileId) return { ok: false };
    return await sendSticker(token, chatId, fileId);
  } catch {
    return { ok: false };
  }
}

export function normalizeMiniAppUrl(raw) {
  let value = String(raw || '').trim();
  if (!value) return '';
  // Remove surrounding quotes/angle brackets/trailing punctuation from chat messages
  value = value.replace(/^[<("'`]+/, '').replace(/[>)"'`.,;!]+$/, '').trim();
  if (!value || /\s/.test(value)) return '';
  if (/^http:\/\//i.test(value)) return '';
  if (!/^https:\/\//i.test(value)) {
    if (/^[a-z]+:\/\//i.test(value)) return '';
    value = `https://${value}`;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return '';
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || !host.includes('.')) return '';
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return '';
    if (!/^[a-z0-9.-]+$/i.test(host)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function getCustomMiniAppUrl(bot) {
  const raw = bot?.miniapp_config?.url;
  return normalizeMiniAppUrl(raw);
}

export function extractUrlFromText(text) {
  const input = String(text || '');
  const fullMatch = input.match(/https:\/\/[^\s<>"'`)]+/i);
  if (fullMatch) {
    const normalized = normalizeMiniAppUrl(fullMatch[0]);
    if (normalized) return normalized;
  }
  const domainMatch = input.match(/\b([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.[a-z]{2,}(?:\/[^\s<>"'`)]*)?)/i);
  if (domainMatch) {
    const candidate = domainMatch[1];
    if (!/\.(py|js|ts|json|zip|sql|env|txt|png|jpg|jpeg|pdf)$/i.test(candidate)) {
      const normalized = normalizeMiniAppUrl(candidate);
      if (normalized) return normalized;
    }
  }
  return '';
}

export async function syncBotMenuButton(botToken, miniAppUrl, text = '📱 Ilovani ochish') {
  const cleanUrl = normalizeMiniAppUrl(miniAppUrl);
  if (cleanUrl) {
    return callTelegram(botToken, 'setChatMenuButton', {
      menu_button: {
        type: 'web_app',
        text: String(text || '📱 Ilovani ochish').slice(0, 32),
        web_app: { url: cleanUrl },
      },
    }).catch(() => ({ ok: false }));
  }
  return callTelegram(botToken, 'setChatMenuButton', {
    menu_button: { type: 'default' },
  }).catch(() => ({ ok: false }));
}


