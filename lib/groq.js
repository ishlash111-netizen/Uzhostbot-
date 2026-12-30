const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';

function getGroqConfig() {
  const apiKey = String(process.env.GROQ_API_KEY || '').trim();
  const model = String(process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL).trim() || DEFAULT_GROQ_MODEL;
  return { apiKey, model };
}

export function isGroqConfigured() {
  return Boolean(getGroqConfig().apiKey);
}

async function callGroqChat(messages, { temperature = 0.6, maxTokens = 600, timeoutMs = 8000, jsonMode = false } = {}) {
  const { apiKey, model } = getGroqConfig();
  if (!apiKey) {
    throw new Error('GROQ_API_KEY sozlanmagan');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const body = {
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
    };
    if (jsonMode) {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error('Groq API error:', res.status, errText.slice(0, 300));
      throw new Error(`Groq API xatosi (${res.status})`);
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content || typeof content !== 'string') {
      throw new Error("Groq javobi bo'sh keldi");
    }
    return content.trim();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Foydalanuvchining 1 gaplik biznes tavsifidan bot sozlamalarini (O'zbek lotin alifbosida) yaratadi.
 * @param {string} description
 * @returns {Promise<{ start_text: string, buttons: Array<{ label: string, reply_text: string }>, ai_prompt: string }>}
 */
export async function generateBotConfig(description) {
  const cleanDesc = String(description || '').trim().slice(0, 1000);
  if (!cleanDesc) {
    throw new Error("Biznes tavsifi bo'sh bo'lishi mumkin emas");
  }

  const systemPrompt = [
    "Sen Telegram bot konstruktor yordamchisisansan.",
    "Foydalanuvchi o'z biznesi yoki loyihasi haqida qisqa tavsif beradi.",
    "Sen FAQAT quyidagi qat'iy JSON formatda javob qaytarishing kerak (hech qanday qo'shimcha matnsiz):",
    '{',
    '  "start_text": "Do\'stona /start salomlashuv matni (o\'zbek lotin yozuvida, 2-4 qator)",',
    '  "buttons": [',
    '    { "id": "btn_1", "label": "Qisqa tugma nomi (max 25 belgi)", "reply": "Foydali javob matni (o\'zbek lotin yozuvida)" }',
    '  ],',
    '  "ai_prompt": "Botning AI yordamchisi uchun qat\'iy tizim yo\'riqnomasi: foydalanuvchi savollariga FAQAT egasi bergan faktlar asosida o\'zbek tilida (lotin) xushmuomala va qisqa javob ber, bilmagan ma\'lumotni o\'ylab topma.",',
    '  "miniapp": {',
    '    "title": "Mini ilova sarlavhasi (max 32 belgi)",',
    '    "subtitle": "1 qatorli qisqa tavsif (max 120 belgi)",',
    '    "accent_color": "#0050CB",',
    '    "cta_text": "Buyurtma berish",',
    '    "items": [',
    '      { "title": "Xizmat/mahsulot nomi", "price": "300 000 so\'m", "description": "Qisqa tavsif" }',
    '    ]',
    '  }',
    '}',
    'Qoidalar:',
    '- Barcha matnlar O\'zbek tilida (lotin yozuvida) bo\'lsin.',
    '- buttons massivida 2 tadan 6 tagacha foydali tugma bo\'lsin, har bir label max 25 belgi.',
    '- miniapp.items massivida 2 tadan 6 tagacha mahsulot/xizmat kartasi bo\'lsin.',
    '- Hech qanday markdown ``` belgisiz faqat toza JSON qaytar.',
  ].join('\n');

  const raw = await callGroqChat(
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: cleanDesc },
    ],
    { temperature: 0.5, maxTokens: 900, timeoutMs: 10000, jsonMode: true }
  );

  const stripped = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(stripped);
  } catch {
    const match = stripped.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new Error("AI javobini JSON formatida o'qib bo'lmadi");
    }
    try {
      parsed = JSON.parse(match[0]);
    } catch {
      throw new Error("AI javobini JSON formatida o'qib bo'lmadi");
    }
  }

  const startText = String(parsed?.start_text || '').trim().slice(0, 1500);
  const aiPrompt = String(parsed?.ai_prompt || '').trim().slice(0, 2000);
  const rawButtons = Array.isArray(parsed?.buttons) ? parsed.buttons : [];

  const seenIds = new Set();
  const buttons = rawButtons
    .map((b, idx) => {
      let id = String(b?.id || `btn_${idx + 1}`)
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 24);
      if (!id || seenIds.has(id)) {
        id = `btn_${idx + 1}`;
      }
      seenIds.add(id);
      const reply = String(b?.reply ?? b?.reply_text ?? '').trim().slice(0, 2500);
      return {
        id,
        label: String(b?.label || '').trim().slice(0, 25),
        reply,
        reply_text: reply,
      };
    })
    .filter((b) => b.label && b.reply_text)
    .slice(0, 6);

  if (!startText) {
    throw new Error("AI /start matnini yarata olmadi");
  }

  const rawMini = parsed?.miniapp && typeof parsed.miniapp === 'object' ? parsed.miniapp : {};
  const rawItems = Array.isArray(rawMini.items) ? rawMini.items : [];
  const sanitizedItems = rawItems
    .map((it) => ({
      title: String(it?.title || '').trim().slice(0, 60),
      price: String(it?.price || '').trim().slice(0, 40),
      description: String(it?.description || '').trim().slice(0, 180),
    }))
    .filter((it) => it.title)
    .slice(0, 8);

  const fallbackItems = buttons.slice(0, 6).map((b) => ({
    title: b.label,
    price: '',
    description: b.reply.slice(0, 140),
  }));

  const rawAccent = String(rawMini.accent_color || '').trim();
  const miniapp = {
    title: String(rawMini.title || '').trim().slice(0, 48) || cleanDesc.slice(0, 36),
    subtitle: String(rawMini.subtitle || startText.split('\n')[0] || '').trim().slice(0, 140),
    accent_color: /^#[0-9a-fA-F]{6}$/.test(rawAccent) ? rawAccent : '#0050CB',
    cta_text: String(rawMini.cta_text || "So'rov qoldirish").trim().slice(0, 36),
    items: sanitizedItems.length > 0 ? sanitizedItems : fallbackItems,
  };

  return {
    start_text: startText,
    buttons,
    ai_prompt: aiPrompt || `Sen "${cleanDesc}" loyihasining foydali yordamchisisansan. Har doim o'zbek tilida (lotin yozuvida) qisqa, xushmuomala va aniq javob ber.`,
    miniapp,
  };
}

/**
 * Ulangan botning AI yordamchisi uchun qisqa va xavfsiz javob qaytaradi (8s timeout).
 * @param {string} systemPrompt
 * @param {string} userMessage
 * @returns {Promise<string>}
 */
export async function askGroq(systemPrompt, userMessage) {
  if (!isGroqConfigured()) {
    return "🤖 AI yordamchi hozircha sozlanmagan. Iltimos, menyudagi tugmalardan foydalaning.";
  }

  const sys = [
    String(systemPrompt || '').trim().slice(0, 2500),
    "Javobni o'zbek tilida (lotin yozuvida), qisqa, aniq va samimiy yoz.",
  ]
    .filter(Boolean)
    .join('\n\n');

  try {
    return await callGroqChat(
      [
        { role: 'system', content: sys },
        { role: 'user', content: String(userMessage || '').trim().slice(0, 1500) },
      ],
      { temperature: 0.6, maxTokens: 500, timeoutMs: 8000 }
    );
  } catch (err) {
    console.error('askGroq fallback triggered:', err instanceof Error ? err.message : err);
    return "⏳ Hozir AI yordamchi band. Iltimos, birozdan so'ng qayta urinib ko'ring yoki menyudagi tugmalardan foydalaning.";
  }
}
