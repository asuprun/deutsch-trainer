import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SchemaType, type ResponseSchema } from '@google/generative-ai';
import { getGemini, callWithCascade } from '@/lib/gemini/client';

export const runtime = 'nodejs';
export const maxDuration = 60;

function err(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

const bodySchema = z.object({
  words: z.array(z.string().min(1).max(200)).min(1).max(30),
});

const responseSchema: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    cards: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT,
        properties: {
          front:     { type: SchemaType.STRING },
          back:      { type: SchemaType.STRING },
          word_type: { type: SchemaType.STRING },
          gender:    { type: SchemaType.STRING },
          plural:    { type: SchemaType.STRING },
          forms: {
            type: SchemaType.OBJECT,
            properties: {
              infinitiv:    { type: SchemaType.STRING },
              praesens:     { type: SchemaType.STRING },
              praeteritum:  { type: SchemaType.STRING },
              partizip_2:   { type: SchemaType.STRING },
              hilfsverb:    { type: SchemaType.STRING },
              trennbar:     { type: SchemaType.BOOLEAN },
              praeposition: { type: SchemaType.STRING },
              kasus:        { type: SchemaType.STRING },
              komparativ:   { type: SchemaType.STRING },
              superlativ:   { type: SchemaType.STRING },
            },
            // Pflichtfelder (leer erlaubt), sonst lässt das Lite-Modell die Rektion einfach weg
            required: ['praeposition', 'kasus'],
          },
          examples: {
            type: SchemaType.ARRAY,
            items: {
              type: SchemaType.OBJECT,
              properties: {
                de: { type: SchemaType.STRING },
                ru: { type: SchemaType.STRING },
              },
              required: ['de', 'ru'],
            },
          },
          tags: {
            type: SchemaType.ARRAY,
            items: { type: SchemaType.STRING },
          },
        },
        required: ['front', 'back', 'word_type', 'examples', 'tags'],
      },
    },
  },
  required: ['cards'],
};

const SYSTEM_PROMPT = `Ты — преподаватель немецкого языка. Для каждого переданного слова или фразы создай карточку. Для существительных укажи артикль в front (например: 'der Hund'), gender, plural. Для глаголов укажи forms: {infinitiv, praesens (3-е лицо ед.ч., напр. «er wächst» → «wächst»), praeteritum, partizip_2, hilfsverb, trennbar, praeposition, kasus} (praeposition/kasus всегда присутствуют, для слов без предлога — пустая строка). Если у глагола есть фиксированный предлог (warten auf, denken an, sich freuen über) — заполни praeposition (один предлог, напр. «auf») и kasus (Akkusativ/Dativ/Genitiv — падеж после этого предлога); иначе оставь пустыми. Если у глагола НЕСКОЛЬКО управлений с разными предлогами (erzählen von + Dativ / über + Akkusativ) — создай отдельную карточку на каждое управление с одинаковым front (инфинитив без предлога) и в примерах используй именно этот предлог. Для прилагательных — forms: {komparativ, superlativ} если неправильные. Перевод на русский в back. Добавь 1-2 примера. Верни JSON по схеме.`;

export async function POST(req: Request) {
  let body: unknown;
  try { body = await req.json(); } catch { return err('BAD_REQUEST', 'Invalid JSON', 400); }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return err('VALIDATION_ERROR', 'Bad request', 400);

  const { words } = parsed.data;

  const prompt = `${SYSTEM_PROMPT}\n\nСлова для создания карточек:\n${words.map((w, i) => `${i + 1}. ${w}`).join('\n')}`;

  try {
    const { result: data } = await callWithCascade(async (modelName) => {
      const model = getGemini().getGenerativeModel({
        model: modelName,
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema,
          temperature: 0.5,
          maxOutputTokens: 4096,
        },
      });
      const res = await model.generateContent(prompt);
      return JSON.parse(res.response.text());
    });

    // Rektion normalisieren: ein Präp. pro Karte, Kasus großgeschrieben, leere Felder weg
    const cards = (data.cards ?? []).map((c: { forms?: Record<string, string> }) => {
      const f = { ...(c.forms ?? {}) };
      const prep = (f.praeposition ?? '').trim().toLowerCase().split(/[/,;]| oder | und /i)[0].trim();
      const k = (f.kasus ?? '').trim().toLowerCase();
      if (prep) { f.praeposition = prep; f.kasus = k.charAt(0).toUpperCase() + k.slice(1); }
      else { delete f.praeposition; delete f.kasus; }
      return { ...c, forms: f };
    });
    return NextResponse.json({ cards });
  } catch (e) {
    const raw = e instanceof Error ? e.message : 'Gemini error';
    console.error('[cards/generate-from-words]', raw);
    let userMsg = raw;
    if (/503|overload|unavailable|high demand/i.test(raw)) {
      userMsg = 'Gemini сейчас перегружен. Подожди минуту и попробуй снова.';
    } else if (/429|quota|rate.?limit/i.test(raw)) {
      userMsg = 'Превышен лимит Gemini API. Подожди минуту или дождись сброса в полночь UTC.';
    }
    return err('GEMINI_ERROR', userMsg, 503);
  }
}
