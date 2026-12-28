import Busboy from 'busboy';
import { authenticateRequest, handleCors, sendJson } from '../../lib/auth.js';
import { escapeHtml, sendMediaBuffer, sendMediaById, sendMessage } from '../../lib/telegram.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

const MAX_BROADCAST_FILE_SIZE = 4.4 * 1024 * 1024; // Vercel serverless limit ~4.5 MB
const BATCH_SIZE = 20;

function getExtension(fileName) {
  const clean = String(fileName || '').trim();
  const idx = clean.lastIndexOf('.');
  if (idx === -1) return '';
  return clean.slice(idx).toLowerCase();
}

function detectMediaMethod(fileName, mimeType) {
  const mime = String(mimeType || '').toLowerCase();
  const ext = getExtension(fileName);

  if (mime === 'image/gif' || ext === '.gif') {
    return { method: 'sendAnimation', field: 'animation', resultKey: 'animation' };
  }
  if (
    (mime.startsWith('image/') && !mime.includes('svg')) ||
    ['.jpg', '.jpeg', '.png', '.webp'].includes(ext)
  ) {
    return { method: 'sendPhoto', field: 'photo', resultKey: 'photo' };
  }
  if (
    mime.startsWith('video/') ||
    ['.mp4', '.mov', '.webm', '.m4v'].includes(ext)
  ) {
    return { method: 'sendVideo', field: 'video', resultKey: 'video' };
  }
  return { method: 'sendDocument', field: 'document', resultKey: 'document' };
}

function extractFileId(tgResult, resultKey) {
  if (!tgResult?.ok || !tgResult.result) return null;
  if (resultKey === 'photo') {
    const arr = tgResult.result.photo;
    if (Array.isArray(arr) && arr.length > 0) {
      return arr[arr.length - 1].file_id || null;
    }
    return null;
  }
  return tgResult.result[resultKey]?.file_id || tgResult.result.document?.file_id || null;
}

function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    const busboy = Busboy({
      headers: req.headers,
      limits: {
        fileSize: MAX_BROADCAST_FILE_SIZE,
        files: 1,
        fields: 5,
        fieldSize: 10000,
      },
    });

    let target = 'all';
    let text = '';
    let fileBuffer = null;
    let fileName = '';
    let mimeType = 'application/octet-stream';
    let truncated = false;

    busboy.on('field', (name, value) => {
      if (name === 'target') {
        target = String(value || 'all').trim();
      } else if (name === 'text') {
        text = String(value || '').trim().slice(0, 3500);
      }
    });

    busboy.on('file', (name, stream, info) => {
      if (name !== 'file') {
        stream.resume();
        return;
      }
      fileName = String(info.filename || 'media.bin').trim();
      mimeType = info.mimeType || 'application/octet-stream';
      const chunks = [];
      stream.on('data', (chunk) => chunks.push(chunk));
      stream.on('limit', () => {
        truncated = true;
      });
      stream.on('end', () => {
        fileBuffer = Buffer.concat(chunks);
      });
    });

    busboy.on('error', reject);
    busboy.on('finish', () => {
      resolve({ target, text, fileBuffer, fileName, mimeType, truncated });
    });

    req.pipe(busboy);
  });
}

export default async function handler(req, res) {
  if (handleCors(req, res)) return;
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: "Faqat POST so'rov qabul qilinadi" });
  }

  const auth = await authenticateRequest(req, res);
  if (!auth) return;
  if (!auth.isAdmin) {
    return sendJson(res, 403, { error: "Bu bo'lim faqat platforma administratori uchun yopiq." });
  }

  const masterToken = String(process.env.MASTER_BOT_TOKEN || '').trim();
  if (!masterToken) {
    return sendJson(res, 500, { error: 'MASTER_BOT_TOKEN sozlanmagan' });
  }

  let parsed;
  try {
    parsed = await parseMultipart(req);
  } catch (err) {
    console.error('admin-broadcast parse error:', err);
    return sendJson(res, 400, { error: "So'rovni o'qib bo'lmadi." });
  }

  if (parsed.truncated) {
    return sendJson(res, 413, {
      error: "Fayl hajmi 4.4 MB dan oshmasligi kerak (Vercel cheklovi).",
    });
  }

  const hasFile = Boolean(parsed.fileBuffer && parsed.fileBuffer.length > 0);
  const hasText = Boolean(parsed.text);
  if (!hasFile && !hasText) {
    return sendJson(res, 400, { error: 'Xabar matni yoki biror fayl/media tanlang.' });
  }

  const { supabase, tgUser } = auth;
  let query = supabase.from('owners').select('tg_user_id, plan, is_registered, is_banned');
  if (parsed.target === 'registered') {
    query = query.eq('is_registered', true);
  } else if (parsed.target === 'paid') {
    query = query.in('plan', ['pro', 'business']);
  } else if (parsed.target === 'free') {
    query = query.eq('plan', 'free');
  }

  const { data: targets, error: targetErr } = await query;
  if (targetErr) {
    console.error('admin-broadcast owners query error:', targetErr);
    return sendJson(res, 500, { error: "Foydalanuvchilar ro'yxatini olib bo'lmadi." });
  }

  const recipients = (targets || []).filter((u) => !u.is_banned);
  if (recipients.length === 0) {
    return sendJson(res, 200, { ok: true, total: 0, sent: 0, failed: 0 });
  }

  const formattedText = hasText
    ? `📢 <b>UzHosting yangiligi:</b>\n\n${escapeHtml(parsed.text)}`
    : '';
  const useCaption = Boolean(hasFile && formattedText && formattedText.length <= 1020);
  const sendFollowUpText = Boolean(hasFile && formattedText && !useCaption);
  const caption = useCaption ? formattedText : '';

  let sent = 0;
  let failed = 0;

  if (!hasFile) {
    for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
      const batch = recipients.slice(i, i + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map((u) => sendMessage(masterToken, u.tg_user_id, formattedText))
      );
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value?.ok) sent += 1;
        else failed += 1;
      }
    }
    return sendJson(res, 200, { ok: true, total: recipients.length, sent, failed });
  }

  // Upload media binary once to obtain reusable Telegram file_id
  const mediaSpec = detectMediaMethod(parsed.fileName, parsed.mimeType);
  let cachedFileId = null;
  let alreadySentToId = null;
  let uploadErrDesc = null;

  // Try uploading via admin chat first (acts as preview copy & avoids hitting a blocked user first)
  const adminChatId = tgUser?.tg_user_id;
  if (adminChatId) {
    const adminUpload = await sendMediaBuffer(
      masterToken,
      adminChatId,
      mediaSpec.method,
      mediaSpec.field,
      parsed.fileBuffer,
      parsed.fileName,
      parsed.mimeType,
      caption
    );
    cachedFileId = extractFileId(adminUpload, mediaSpec.resultKey);
    if (cachedFileId) {
      if (recipients.some((u) => Number(u.tg_user_id) === Number(adminChatId))) {
        alreadySentToId = Number(adminChatId);
        sent += 1;
        if (sendFollowUpText) {
          await sendMessage(masterToken, adminChatId, formattedText);
        }
      }
    } else {
      uploadErrDesc = adminUpload?.description || null;
    }
  }

  // Fallback: if admin upload failed, upload via the first recipient directly
  let remaining = recipients.filter((u) => Number(u.tg_user_id) !== alreadySentToId);
  if (!cachedFileId && remaining.length > 0) {
    const first = remaining[0];
    remaining = remaining.slice(1);
    const firstUpload = await sendMediaBuffer(
      masterToken,
      first.tg_user_id,
      mediaSpec.method,
      mediaSpec.field,
      parsed.fileBuffer,
      parsed.fileName,
      parsed.mimeType,
      caption
    );
    cachedFileId = extractFileId(firstUpload, mediaSpec.resultKey);
    if (firstUpload?.ok) {
      sent += 1;
      if (sendFollowUpText) {
        await sendMessage(masterToken, first.tg_user_id, formattedText);
      }
    } else {
      failed += 1;
      uploadErrDesc = firstUpload?.description || uploadErrDesc;
    }
  }

  if (!cachedFileId) {
    return sendJson(res, 502, {
      error: `Media faylni Telegram'ga yuklab bo'lmadi: ${uploadErrDesc || "Admin botga /start bosmagan bo'lishi mumkin."}`,
    });
  }

  // Broadcast to all remaining users using the cached file_id (fast!)
  for (let i = 0; i < remaining.length; i += BATCH_SIZE) {
    const batch = remaining.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async (u) => {
        const mediaRes = await sendMediaById(
          masterToken,
          u.tg_user_id,
          mediaSpec.method,
          mediaSpec.field,
          cachedFileId,
          caption
        );
        if (mediaRes?.ok && sendFollowUpText) {
          await sendMessage(masterToken, u.tg_user_id, formattedText);
        }
        return mediaRes;
      })
    );
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value?.ok) sent += 1;
      else failed += 1;
    }
  }

  return sendJson(res, 200, {
    ok: true,
    total: recipients.length,
    sent,
    failed,
  });
}
