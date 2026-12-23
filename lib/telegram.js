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

export async function sendDocumentBuffer(token, chatId, buffer, fileName, mimeType, caption) {
  const form = new FormData();
  form.append('chat_id', String(chatId));
  if (caption) {
    form.append('caption', caption);
    form.append('parse_mode', 'HTML');
  }
  const safeName = String(fileName || 'bot_file.txt').replace(/[^a-zA-Z0-9._-]/g, '_');
  const blob = new Blob([buffer], { type: mimeType || 'application/octet-stream' });
  form.append('document', blob, safeName);

  const cleanToken = String(token || '').trim();
  const response = await fetch(`${TG_API_BASE}/bot${cleanToken}/sendDocument`, {
    method: 'POST',
    body: form,
  });

  const data = await response.json();
  return { status: response.status, ...data };
}

export async function getMe(token) {
  return callTelegram(token, 'getMe');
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
