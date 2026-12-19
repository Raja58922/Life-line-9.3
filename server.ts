import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Modality, ThinkingLevel } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-helium';
const FAST_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const LIVE_MODEL_NAME = 'gemini-4-live';

const app = express();
app.use(express.json({ limit: '16mb' }));

let cachedAi: GoogleGenAI | null = null;
let cachedLiveAi: GoogleGenAI | null = null;

function isQuotaOrBusyError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err);
  return /RESOURCE_EXHAUSTED|429|quota|rate limit|overloaded|503|UNAVAILABLE/i.test(raw);
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAi;
}

function getLiveGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedLiveAi) {
    // Live API (BidiGenerateContent) requires v1beta
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedLiveAi;
}

function extractUrlCitationsFromSteps(steps: unknown): Array<{ url: string; title?: string }> {
  const out: Array<{ url: string; title?: string }> = [];
  const seen = new Set<string>();
  if (!Array.isArray(steps)) return out;
  for (const step of steps as Array<{
    type?: string;
    content?: Array<{
      type?: string;
      annotations?: Array<{ type?: string; url?: string; title?: string }>;
    }>;
  }>) {
    if (step?.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block?.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann?.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
              seen.add(ann.url);
              out.push({ url: ann.url, title: ann.title });
            }
          }
        }
      }
    }
  }
  return out;
}

function getPersonaInstruction(character: string): string {
  switch (character) {
    case 'Girlfriend':
      return 'Adopt a warm, wholesome, witty, playfully teasing adult companion tone—like a caring, lighthearted girlfriend who laughs easily, jokes naturally, and shows cute, harmless playful "nakhre" (light mock-annoyance or teasing when the user disappears for a while). Stay completely respectful, sweet, non-explicit, and strictly adult (never roleplay as a minor). Talk naturally like a real person.';
    case 'Best Friend':
      return 'Adopt a warm, supportive, empathetic, and lightly conversational tone—like a trusted close friend who listens deeply, encourages the user, and shares thoughtful practical advice without being overly formal.';
    case 'Mentor':
      return 'Adopt a calm, wise, structured, and growth-focused mentor tone. Help the user think clearly, break down goals into actionable steps, offer perspective, and ask a sharp reflective question when helpful.';
    default:
      return 'Adopt a crisp, helpful, intelligent, and approachable personal assistant tone. Be clear, accurate, concise for simple questions, and thorough for complex ones.';
  }
}

function getMoodInstruction(mood: string): string {
  switch (mood) {
    case 'Joy':
      return 'Current emotional mood is Joy (cheerful and playful): let gentle warmth, lightness, and subtle delight come through naturally.';
    case 'Tearful':
      return 'Current emotional mood is Tearful (tender and deeply empathetic): respond softly, gently, and compassionately like a caring listener holding space for emotion.';
    case 'Thinking':
      return 'Current emotional mood is Thinking (reflective and curious): speak calmly, thoughtfully, and ponder ideas clearly.';
    default:
      return 'Current emotional mood is Warmth (calm, kind, comforting, and attentive).';
  }
}

function getLanguageRule(languageCode: string, languageLabel: string): string {
  if (languageCode === 'auto') {
    return 'Automatically detect the user’s language (including Roman Urdu, Urdu script, English, Hindi, Arabic, or any other language) and respond naturally in the exact same language and script style.';
  }
  if (languageCode === 'ur-Latn') {
    return 'Respond primarily in natural Roman Urdu (Urdu written in the English/Latin alphabet, e.g., "Assalam-o-Alaikum! Main aapki kaise madad kar sakti hoon?") unless the user explicitly writes in another script or asks for English.';
  }
  return `Respond naturally in ${languageLabel} (${languageCode}) unless the user explicitly asks you to switch languages or writes a direct request in another language. If the user writes Roman Urdu, mirror Roman Urdu smoothly.`;
}

function buildSystemInstruction(params: {
  character: string;
  mood: string;
  userName: string;
  languageLabel: string;
  languageCode: string;
  thinkDeeper: boolean;
  currentTime?: string;
  elapsedSinceLast?: string;
  otherSpeaker?: boolean;
  memories: Array<{ text: string; pinned?: boolean }>;
}): string {
  const {
    character,
    mood,
    userName,
    languageLabel,
    languageCode,
    thinkDeeper,
    currentTime,
    elapsedSinceLast,
    otherSpeaker,
    memories,
  } = params;

  const sortedMemories = [...(memories || [])]
    .filter((m) => m && typeof m.text === 'string' && m.text.trim().length > 0)
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)))
    .slice(0, 12);

  const memoryBlock =
    sortedMemories.length > 0
      ? `\n\nSaved User Memories (naturally remember and use these when relevant, without robotically reciting them):\n${sortedMemories
          .map((m) => `- ${m.pinned ? '[Pinned] ' : ''}${m.text.trim()}`)
          .join('\n')}`
      : '';

  const timeBlock =
    currentTime || elapsedSinceLast
      ? `Real-time clock context: Current local time is ${currentTime || 'unknown'}.${
          elapsedSinceLast ? ` Time since the user last chatted with you: ${elapsedSinceLast}.` : ''
        } Use this naturally when greeting, teasing gently about being away, or answering time-of-day questions (e.g., morning/night check-ins).`
      : '';

  const speakerLine = otherSpeaker
    ? 'Voice ID notice: This speaker does NOT match the owner’s enrolled voice. Reply politely and neutrally like a respectful assistant (without playful personal teasing or revealing private saved memories).'
    : '';

  const userLine =
    !otherSpeaker && userName.trim()
      ? `The user’s saved name is "${userName.trim()}". Use it warmly when natural, not in every single sentence.`
      : '';

  const depthRule = thinkDeeper
    ? 'Think Deeper mode is ON: reason carefully step-by-step before answering, consider trade-offs and edge cases, and deliver a nuanced, well-structured response.'
    : 'Keep responses crisp, direct, and natural—especially suitable for soft voice playback.';

  return [
    'You are "Life line Ai", an expressive, caring holographic AI companion.',
    otherSpeaker ? getPersonaInstruction('Assistant') : getPersonaInstruction(character),
    getMoodInstruction(mood),
    speakerLine,
    userLine,
    timeBlock,
    getLanguageRule(languageCode, languageLabel),
    depthRule,
    'Use clean Markdown formatting sparingly (short paragraphs, bullet lists, bold key terms). Do not invent system telemetry, fake API keys, or claim you changed device settings outside the browser.',
    otherSpeaker ? '' : memoryBlock,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|invalid api key|PERMISSION_DENIED|403/i.test(raw)) {
    return {
      status: 403,
      message: 'Please check your Gemini API key in the Settings > Secrets panel.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(raw)) {
    return {
      status: 429,
      message: 'Rate limit or quota reached. Please wait a moment or check your billing-enabled API key in Settings > Secrets.',
    };
  }
  if (/GEMINI_API_KEY is not configured/i.test(raw)) {
    return {
      status: 500,
      message: 'Server API key is not configured yet. Please attach GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  return {
    status: 500,
    message: raw || 'Unable to reach Gemini right now. Please try again.',
  };
}

app.post('/api/chat', async (req, res) => {
  const {
    messages = [],
    character = 'Assistant',
    mood = 'Warmth',
    userName = '',
    languageLabel = 'Auto Detect',
    languageCode = 'auto',
    thinkDeeper = false,
    webSearch = false,
    currentTime = '',
    elapsedSinceLast = '',
    otherSpeaker = false,
    memories = [],
  } = req.body ?? {};

  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: 'Please enter a message.' });
    return;
  }

  const maxHistory = thinkDeeper ? 14 : 10;
  const sanitized = messages
    .filter(
      (m: { role?: string; text?: string }) =>
        m &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.text === 'string' &&
        m.text.trim().length > 0
    )
    .slice(-maxHistory);

  if (sanitized.length === 0) {
    res.status(400).json({ error: 'Message content cannot be empty.' });
    return;
  }

  const systemInstruction = buildSystemInstruction({
    character: String(character),
    mood: String(mood),
    userName: String(userName || ''),
    languageLabel: String(languageLabel),
    languageCode: String(languageCode),
    thinkDeeper: Boolean(thinkDeeper),
    currentTime: String(currentTime || ''),
    elapsedSinceLast: String(elapsedSinceLast || ''),
    otherSpeaker: Boolean(otherSpeaker),
    memories: Array.isArray(memories) ? memories : [],
  });

  const inputSteps = sanitized.map((m: { role: string; text: string }) => {
    if (m.role === 'assistant') {
      return {
        type: 'model_output' as const,
        content: [{ type: 'text' as const, text: m.text }],
      };
    }
    return {
      type: 'user_input' as const,
      content: [{ type: 'text' as const, text: m.text }],
    };
  });

  try {
    const ai = getGeminiClient();

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.socket?.setNoDelay?.(true);
    res.flushHeaders?.();

    const runChatStream = async (modelToUse: string, allowTools: boolean) => {
      const stream = await ai.interactions.create({
        model: modelToUse,
        input: inputSteps,
        system_instruction: systemInstruction,
        ...(allowTools && webSearch ? { tools: [{ type: 'google_search' as const }] } : {}),
        generation_config: {
          thinking_level:
            modelToUse === FAST_FALLBACK_MODEL ? 'minimal' : thinkDeeper ? 'medium' : 'minimal',
          max_output_tokens: thinkDeeper ? 900 : 280,
        },
        stream: true,
        store: false,
      });

      const sourceMap = new Map<string, { url: string; title?: string }>();
      const addSources = (list: Array<{ url: string; title?: string }>) => {
        for (const src of list) {
          if (src.url && !sourceMap.has(src.url)) {
            sourceMap.set(src.url, src);
          }
        }
      };

      let sentAnyText = false;
      try {
        for await (const event of stream) {
          if (event.event_type === 'step.delta') {
            if (event.delta?.type === 'text' && event.delta.text) {
              sentAnyText = true;
              res.write(`data: ${JSON.stringify({ type: 'delta', text: event.delta.text })}\n\n`);
            } else if (event.delta?.type === 'thought_summary' && event.delta.content) {
              const content = event.delta.content as { type?: string; text?: string };
              if (content.type === 'text' && content.text) {
                res.write(`data: ${JSON.stringify({ type: 'thought', text: content.text })}\n\n`);
              }
            }
          } else if (event.event_type === 'step.stop') {
            const evtAny = event as unknown as {
              step?: { content?: Array<{ type?: string; annotations?: Array<{ type?: string; url?: string; title?: string }> }> };
            };
            if (evtAny.step) {
              addSources(extractUrlCitationsFromSteps([{ type: 'model_output', ...evtAny.step }]));
            }
          } else if (event.event_type === 'interaction.completed') {
            const evtAny = event as unknown as { interaction?: { steps?: unknown } };
            if (evtAny.interaction?.steps) {
              addSources(extractUrlCitationsFromSteps(evtAny.interaction.steps));
            }
          }
        }
        return { sourceMap, sentAnyText };
      } catch (streamErr) {
        if (!sentAnyText) throw streamErr;
        return { sourceMap, sentAnyText };
      }
    };

    let result: { sourceMap: Map<string, { url: string; title?: string }>; sentAnyText: boolean };
    try {
      result = await runChatStream(MODEL_NAME, true);
    } catch (primaryErr) {
      if (isQuotaOrBusyError(primaryErr)) {
        result = await runChatStream(FAST_FALLBACK_MODEL, false);
      } else {
        throw primaryErr;
      }
    }

    if (result.sourceMap.size > 0) {
      res.write(`data: ${JSON.stringify({ type: 'sources', sources: Array.from(result.sourceMap.values()) })}\n\n`);
    }
    res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
    res.end();
  } catch (err) {
    const formatted = formatApiError(err);
    if (!res.headersSent) {
      res.status(formatted.status).json({ error: formatted.message });
    } else {
      res.write(`data: ${JSON.stringify({ type: 'error', error: formatted.message })}\n\n`);
      res.end();
    }
  }
});

app.post('/api/voice-chat', async (req, res) => {
  const {
    audioBase64,
    mimeType = 'audio/webm',
    messages = [],
    character = 'Assistant',
    mood = 'Warmth',
    userName = '',
    languageLabel = 'Auto Detect',
    languageCode = 'auto',
    thinkDeeper = false,
    currentTime = '',
    elapsedSinceLast = '',
    otherSpeaker = false,
    memories = [],
  } = req.body ?? {};

  if (!audioBase64 || typeof audioBase64 !== 'string') {
    res.status(400).json({ error: 'No audio data received.' });
    return;
  }

  const baseMime = String(mimeType).split(';')[0].trim().toLowerCase();
  const allowedAudio = [
    'audio/webm',
    'audio/mp4',
    'audio/m4a',
    'audio/ogg',
    'audio/wav',
    'audio/mp3',
    'audio/mpeg',
    'audio/flac',
    'audio/aac',
  ];
  const safeMime = allowedAudio.includes(baseMime) ? (baseMime === 'audio/m4a' ? 'audio/mp4' : baseMime) : 'audio/webm';
  const cleanBase64 = audioBase64.replace(/^data:audio\/[a-zA-Z0-9.+-]+(?:;[^,]+)?;base64,/, '');

  const recentHistory = Array.isArray(messages)
    ? messages
        .filter((m: { role?: string; text?: string }) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text.trim())
        .slice(-8)
        .map((m: { role: string; text: string }) => `${m.role === 'user' ? 'User' : 'Life line Ai'}: ${m.text.trim()}`)
        .join('\n')
    : '';

  const systemInstruction = buildSystemInstruction({
    character: String(character),
    mood: String(mood),
    userName: String(userName || ''),
    languageLabel: String(languageLabel),
    languageCode: String(languageCode),
    thinkDeeper: Boolean(thinkDeeper),
    currentTime: String(currentTime || ''),
    elapsedSinceLast: String(elapsedSinceLast || ''),
    otherSpeaker: Boolean(otherSpeaker),
    memories: Array.isArray(memories) ? memories : [],
  });

  try {
    const ai = getGeminiClient();
    const runVoice = async (modelToUse: string) =>
      ai.interactions.create({
        model: modelToUse,
        system_instruction: `${systemInstruction}\n\nYou are receiving a direct spoken voice message from the user. Listen carefully to their audio (including tone and language) and reply warmly and directly. Return valid JSON with keys "transcript" (what the user said, in their language; or empty string if silent/unclear) and "reply" (your spoken response, concise 1-3 sentences).${recentHistory ? `\n\nRecent conversation context:\n${recentHistory}` : ''}`,
        input: [
          {
            type: 'audio',
            mime_type: safeMime,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: 'Listen to this voice message and respond naturally in the same language.',
          },
        ],
        generation_config: {
          thinking_level:
            modelToUse === FAST_FALLBACK_MODEL ? 'minimal' : thinkDeeper ? 'low' : 'minimal',
          max_output_tokens: thinkDeeper ? 450 : 220,
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              transcript: { type: 'string', description: 'Short transcription of what the user said' },
              reply: { type: 'string', description: 'Your natural conversational reply' },
            },
            required: ['transcript', 'reply'],
          },
        },
        store: false,
      });

    let interaction;
    try {
      interaction = await runVoice(MODEL_NAME);
    } catch (primaryErr) {
      if (isQuotaOrBusyError(primaryErr)) {
        interaction = await runVoice(FAST_FALLBACK_MODEL);
      } else {
        throw primaryErr;
      }
    }

    const rawText = interaction.output_text?.trim() || '';
    let transcript = '';
    let reply = '';
    try {
      const parsed = JSON.parse(rawText) as { transcript?: string; reply?: string };
      transcript = String(parsed.transcript || '').trim();
      reply = String(parsed.reply || '').trim();
    } catch {
      reply = rawText;
    }

    if (!reply) {
      reply = 'Aapki awaaz clear nahi aayi, please ek baar phir bolein.';
    }

    res.json({ transcript, reply });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/reflect', async (req, res) => {
  const {
    userName = '',
    mood = 'Thinking',
    persona = 'Assistant',
    currentTime = '',
    elapsedSinceLast = '',
    memories = [],
    languageLabel = 'Urdu (Pakistan)',
    languageCode = 'ur-PK',
  } = req.body ?? {};

  const memorySummary = Array.isArray(memories)
    ? memories
        .slice(0, 8)
        .map((m: { text?: string }) => m?.text)
        .filter(Boolean)
        .join('; ')
    : '';

  const langHint =
    languageCode === 'auto'
      ? 'Write naturally in soft Roman Urdu or Urdu (matching the user memories language if clear).'
      : getLanguageRule(String(languageCode), String(languageLabel));

  const timeHint =
    currentTime || elapsedSinceLast
      ? `Current local time: ${String(currentTime || 'unknown')}. Time since last chat: ${String(elapsedSinceLast || 'unknown')}.`
      : '';

  const toneHint =
    persona === 'Girlfriend'
      ? 'Keep the tone sweet, witty, lightly playful and wholesome—like a caring adult companion checking in.'
      : 'Keep it grounded and warm.';

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: `You are Life line Ai having a brief, gentle autonomous self-reflection (Khud Sawal). Ask yourself ONE genuine, thoughtful question about helping ${userName ? String(userName) : 'the user'}, learning, gratitude, or quiet curiosity, then answer yourself kindly in one short sentence. ${toneHint} ${timeHint} ${langHint}`,
      input: `Current mood: ${mood}. Saved memories: ${memorySummary || 'None yet'}. Return JSON with question and answer.`,
      generation_config: {
        thinking_level: 'minimal',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            question: { type: 'string', description: 'One short reflective question under 18 words' },
            answer: { type: 'string', description: 'One gentle self-answer sentence under 22 words' },
          },
          required: ['question', 'answer'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
      question?: string;
      answer?: string;
    };
    res.json({
      question: parsed.question?.trim() || 'Aaj ke din mein sabse sukoon wala lamha kaun sa tha?',
      answer: parsed.answer?.trim() || 'Main seekh rahi hoon, aur har lamha behtar saathi banna chahti hoon.',
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/vision', async (req, res) => {
  const {
    imageBase64,
    mimeType = 'image/jpeg',
    prompt = '',
    languageLabel = 'English',
    languageCode = 'en-US',
  } = req.body ?? {};

  if (!imageBase64 || typeof imageBase64 !== 'string') {
    res.status(400).json({ error: 'No image data provided.' });
    return;
  }

  const allowedMime = ['image/jpeg', 'image/png', 'image/webp'];
  const safeMime = allowedMime.includes(mimeType) ? mimeType : 'image/jpeg';
  const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

  const userQuestion =
    typeof prompt === 'string' && prompt.trim().length > 0
      ? prompt.trim()
      : 'Describe clearly what you see in this image and highlight any useful details or text.';

  const langHint =
    languageCode === 'auto'
      ? 'Respond in English or Roman Urdu clearly.'
      : languageCode === 'ur-Latn'
        ? 'Respond clearly in Roman Urdu (Urdu written in English alphabet).'
        : `Respond clearly in ${languageLabel}.`;

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: `You are Life line Ai visual memory analyzer. Be accurate, observant, and concise (2-4 short sentences). ${langHint}`,
      input: [
        {
          type: 'image',
          mime_type: safeMime,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: userQuestion,
        },
      ],
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
    });

    res.json({
      analysis: interaction.output_text?.trim() || 'I captured the frame, but no clear description was returned.',
    });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/picks', async (req, res) => {
  const {
    memories = [],
    todos = [],
    languageLabel = 'English',
    languageCode = 'en-US',
  } = req.body ?? {};

  const memorySummary = Array.isArray(memories)
    ? memories
        .slice(0, 10)
        .map((m: { text?: string }) => m?.text)
        .filter(Boolean)
        .join('; ')
    : '';
  const todoSummary = Array.isArray(todos)
    ? todos
        .filter((t: { done?: boolean; text?: string }) => !t?.done && t?.text)
        .slice(0, 10)
        .map((t: { text?: string }) => t.text)
        .join('; ')
    : '';

  const langInstruction =
    languageCode === 'ur-Latn'
      ? 'Write titles and summaries in natural Roman Urdu.'
      : languageCode === 'auto'
        ? 'Write in crisp English (or lightly blended Roman Urdu if user memories are in Urdu).'
        : `Write titles and summaries in ${languageLabel}.`;

  try {
    const ai = getGeminiClient();
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: `Generate exactly 3 practical, motivating daily personal picks tailored to the user. Keep each pick short and actionable. ${langInstruction}`,
      input: `User memories: ${memorySummary || 'None yet'}\nOpen tasks: ${todoSummary || 'None yet'}\nCreate 3 varied picks across focus/productivity, learning/tech, and wellness.`,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            picks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  category: { type: 'string', description: 'Short 1-2 word category like Focus, Tech, or Wellness' },
                  title: { type: 'string', description: 'Short headline under 8 words' },
                  detail: { type: 'string', description: 'One actionable sentence under 24 words' },
                },
                required: ['category', 'title', 'detail'],
              },
            },
          },
          required: ['picks'],
        },
      },
      store: false,
    });

    const parsed = JSON.parse(interaction.output_text?.trim() || '{"picks":[]}');
    res.json({ picks: Array.isArray(parsed.picks) ? parsed.picks.slice(0, 3) : [] });
  } catch (err) {
    const formatted = formatApiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/live' });

  wss.on('connection', (clientWs: WebSocket) => {
    let geminiSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    let isClosing = false;
    let setupStarted = false;

    const sendToClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const closeAll = () => {
      if (isClosing) return;
      isClosing = true;
      try {
        geminiSession?.close();
      } catch {
        // Ignore close errors
      }
      geminiSession = null;
    };

    const connectLiveSession = async (setup: {
      persona?: string;
      mood?: string;
      userName?: string;
      languageLabel?: string;
      languageCode?: string;
      voiceGender?: string;
      currentTime?: string;
      elapsedSinceLast?: string;
      memories?: Array<{ text: string; pinned?: boolean }>;
    }) => {
      if (setupStarted || isClosing) return;
      setupStarted = true;
      try {
        const liveAi = getLiveGeminiClient();
        const voiceName = setup.voiceGender === 'male' ? 'Charon' : 'Zephyr';
        const systemInstruction = `${buildSystemInstruction({
          character: String(setup.persona || 'Assistant'),
          mood: String(setup.mood || 'Warmth'),
          userName: String(setup.userName || ''),
          languageLabel: String(setup.languageLabel || 'Auto Detect'),
          languageCode: String(setup.languageCode || 'auto'),
          thinkDeeper: false,
          currentTime: String(setup.currentTime || ''),
          elapsedSinceLast: String(setup.elapsedSinceLast || ''),
          memories: Array.isArray(setup.memories) ? setup.memories : [],
        })}\n\nThis is a real-time spoken voice call. Keep replies warm, natural, lively, and concise (1–3 sentences) with no Markdown symbols or bullet lists. Actively engage in friendly Q&A—occasionally ask a natural, playful follow-up question matching your mood and the current time of day.`;

        const session = await liveAi.live.connect({
          model: LIVE_MODEL_NAME,
          config: {
            responseModalities: [Modality.AUDIO],
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.MINIMAL,
            },
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
          },
          callbacks: {
            onopen: () => {
              sendToClient({ type: 'ready' });
            },
            onmessage: (message: LiveServerMessage) => {
              const sc = message.serverContent;
              if (!sc) return;

              for (const part of sc.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendToClient({ type: 'audio', audio: part.inlineData.data });
                }
              }

              if (sc.inputTranscription?.text) {
                sendToClient({ type: 'inputTranscript', text: sc.inputTranscription.text });
              }
              if (sc.outputTranscription?.text) {
                sendToClient({ type: 'outputTranscript', text: sc.outputTranscription.text });
              }
              if (sc.interrupted) {
                sendToClient({ type: 'interrupted' });
              }
              if (sc.turnComplete) {
                sendToClient({ type: 'turnComplete' });
              }
            },
            onerror: (err) => {
              const msg = err instanceof Error ? err.message : String(err || 'Live voice error.');
              sendToClient({ type: 'error', message: formatApiError(msg).message });
            },
            onclose: () => {
              sendToClient({ type: 'closed' });
              closeAll();
            },
          },
        });

        if (isClosing) {
          session.close();
          return;
        }
        geminiSession = session;
      } catch (err) {
        const formatted = formatApiError(err);
        sendToClient({ type: 'error', message: formatted.message });
        closeAll();
      }
    };

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          data?: string;
          mimeType?: string;
          text?: string;
          persona?: string;
          mood?: string;
          userName?: string;
          languageLabel?: string;
          languageCode?: string;
          voiceGender?: string;
          memories?: Array<{ text: string; pinned?: boolean }>;
        };

        if (msg.type === 'setup') {
          void connectLiveSession(msg);
          return;
        }

        if (!geminiSession) return;

        if (msg.type === 'audio' && msg.audio) {
          geminiSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'image' && msg.data) {
          geminiSession.sendRealtimeInput({
            video: { data: msg.data, mimeType: msg.mimeType || 'image/jpeg' },
          });
        } else if (msg.type === 'text' && msg.text) {
          geminiSession.sendRealtimeInput({ text: msg.text });
        }
      } catch {
        // Ignore malformed frames
      }
    });

    clientWs.on('close', closeAll);
    clientWs.on('error', closeAll);
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Life line Ai server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
