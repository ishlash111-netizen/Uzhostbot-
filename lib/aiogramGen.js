function pyStr(value) {
  return JSON.stringify(String(value ?? ''));
}

/**
 * Telegram bot sozlamalaridan tayyor, ishga tushirishga yaroqli aiogram 3.x Python kodini yaratadi.
 * Token va API kalitlar xavfsizlik uchun faqat environment variable'lardan o'qiladi.
 */
export function generateAiogramBotPy({
  botUsername,
  botName,
  startText,
  buttons = [],
  aiEnabled = false,
  aiPrompt = '',
  miniAppUrl = '',
}) {
  const safeButtons = (Array.isArray(buttons) ? buttons : []).slice(0, 12).map((b, i) => ({
    id: String(b?.id || `btn_${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24),
    label: String(b?.label || `Tugma ${i + 1}`).trim().slice(0, 64),
    reply: String(b?.reply_text ?? b?.reply ?? '').trim().slice(0, 3000),
  }));

  const buttonsPy =
    safeButtons.length > 0
      ? safeButtons
          .map(
            (b) =>
              `    ${pyStr(b.id)}: {"label": ${pyStr(b.label)}, "reply": ${pyStr(b.reply)}},`
          )
          .join('\n')
      : '';

  return `"""
@${botUsername || 'my_bot'} (${botName || 'Telegram Bot'}) — aiogram 3.x + Mini App + Groq AI
O'rnatish:
    pip install aiogram>=3.13 aiohttp>=3.9
Ishga tushirish (env o'zgaruvchilarini kiriting):
    export BOT_TOKEN="1234567890:AAH..."
    export GROQ_API_KEY="gsk_..."   # ixtiyoriy (AI javoblar uchun)
    export MINI_APP_URL=${pyStr(miniAppUrl)}
    python bot.py
"""

import asyncio
import logging
import os
import aiohttp
from aiogram import Bot, Dispatcher, F
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.filters import CommandStart
from aiogram.types import (
    CallbackQuery,
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    MenuButtonWebApp,
    Message,
    WebAppInfo,
)

logging.basicConfig(level=logging.INFO)

BOT_TOKEN = os.getenv("BOT_TOKEN", "").strip()
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
GROQ_MODEL = os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile").strip()
MINI_APP_URL = os.getenv("MINI_APP_URL", ${pyStr(miniAppUrl)}).strip()

START_TEXT = ${pyStr(startText || 'Assalomu alaykum! Botimizga xush kelibsiz.')}
AI_ENABLED = ${aiEnabled ? 'True' : 'False'}
AI_PROMPT = ${pyStr(aiPrompt || '')}

BUTTONS = {
${buttonsPy}
}


def build_main_keyboard() -> InlineKeyboardMarkup:
    rows = []
    if MINI_APP_URL.startswith("https://"):
        rows.append([
            InlineKeyboardButton(
                text="📱 Mini Ilovani ochish",
                web_app=WebAppInfo(url=MINI_APP_URL),
            )
        ])

    items = list(BUTTONS.items())
    for i in range(0, len(items), 2):
        row = [
            InlineKeyboardButton(text=btn["label"], callback_data=f"btn:{btn_id}")
            for btn_id, btn in items[i : i + 2]
        ]
        rows.append(row)

    return InlineKeyboardMarkup(inline_keyboard=rows)


async def ask_groq(user_message: str) -> str:
    if not GROQ_API_KEY:
        return "🤖 AI yordamchi hozircha sozlanmagan. Iltimos, menyudagi tugmalardan foydalaning."

    payload = {
        "model": GROQ_MODEL,
        "temperature": 0.6,
        "max_tokens": 500,
        "messages": [
            {
                "role": "system",
                "content": f"{AI_PROMPT}\\n\\nJavobni o'zbek tilida (lotin), qisqa va aniq yoz.",
            },
            {"role": "user", "content": user_message[:1500]},
        ],
    }
    headers = {
        "Authorization": f"Bearer {GROQ_API_KEY}",
        "Content-Type": "application/json",
    }

    try:
        timeout = aiohttp.ClientTimeout(total=10)
        async with aiohttp.ClientSession(timeout=timeout) as session:
            async with session.post(
                "https://api.groq.com/openai/v1/chat/completions",
                json=payload,
                headers=headers,
            ) as resp:
                if resp.status != 200:
                    logging.warning("Groq API status: %s", resp.status)
                    return "⏳ Hozir AI yordamchi band. Birozdan so'ng qayta urinib ko'ring."
                data = await resp.json()
                return data["choices"][0]["message"]["content"].strip()
    except Exception as exc:
        logging.warning("Groq API error: %s", exc)
        return "⏳ Hozir AI yordamchi band. Birozdan so'ng qayta urinib ko'ring."


dp = Dispatcher()


@dp.message(CommandStart())
async def cmd_start(message: Message) -> None:
    await message.answer(START_TEXT, reply_markup=build_main_keyboard())


@dp.callback_query(F.data.startswith("btn:"))
async def on_button_click(callback: CallbackQuery) -> None:
    btn_id = (callback.data or "").split(":", 1)[1]
    btn = BUTTONS.get(btn_id)
    await callback.answer()
    if btn and callback.message:
        await callback.message.answer(btn["reply"])


@dp.message(F.text)
async def on_text_message(message: Message) -> None:
    text = (message.text or "").strip()
    if not text or text.startswith("/"):
        return

    for btn in BUTTONS.values():
        if btn["label"] == text:
            await message.answer(btn["reply"])
            return

    if AI_ENABLED and AI_PROMPT:
        reply = await ask_groq(text)
        await message.answer(reply)


async def main() -> None:
    if not BOT_TOKEN:
        raise RuntimeError("BOT_TOKEN environment variable sozlanmagan!")

    bot = Bot(
        token=BOT_TOKEN,
        default=DefaultBotProperties(parse_mode=ParseMode.HTML),
    )

    if MINI_APP_URL.startswith("https://"):
        try:
            await bot.set_chat_menu_button(
                menu_button=MenuButtonWebApp(
                    text="📱 Ilovani ochish",
                    web_app=WebAppInfo(url=MINI_APP_URL),
                )
            )
        except Exception as exc:
            logging.warning("Menu button o'rnatilmadi: %s", exc)

    logging.info("Bot ishga tushmoqda...")
    await dp.start_polling(bot)


if __name__ == "__main__":
    asyncio.run(main())
`;
}
