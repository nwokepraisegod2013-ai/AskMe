import OpenAI from 'openai';
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenAI } from '@google/genai';

const env = process.env;
const openai = env.OPENAI_API_KEY && new OpenAI();
const claude = env.ANTHROPIC_API_KEY && new Anthropic();
const gemini = env.GEMINI_API_KEY && new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
export const available = { openai: !!openai, claude: !!claude, gemini: !!gemini };
export const names = { openai: 'ChatGPT', claude: 'Claude', gemini: 'Gemini' };

// First in each list is the preferred provider; the rest are backups.
const routes = {
  chat: ['claude', 'openai', 'gemini'],
  research: ['openai', 'gemini', 'claude'],
  files: ['openai', 'claude', 'gemini'],
  image: ['gemini', 'openai', 'claude'],
  video: ['gemini', 'claude', 'openai'],
};
export const chain = task => routes[task].filter(p => available[p]);

export async function streamText(provider, task, system, messages, onText) {
  if (provider === 'openai') {
    const research = task === 'research';
    const stream = await openai.responses.create({
      model: research ? env.OPENAI_RESEARCH_MODEL : env.OPENAI_MODEL,
      instructions: system, input: messages, stream: true,
      ...(research && { tools: [{ type: 'web_search' }] }),
    });
    for await (const e of stream) {
      if (e.type === 'response.output_text.delta') onText(e.delta);
      if (e.type === 'response.failed') throw new Error(e.response.error?.message);
    }
  } else if (provider === 'claude') {
    const stream = claude.messages.stream({
      model: env.ANTHROPIC_MODEL, max_tokens: 16000, system, messages,
      ...(task === 'research' && { tools: [{ type: 'web_search_20250305', name: 'web_search' }] }),
    });
    stream.on('text', onText);
    await stream.finalMessage();
  } else {
    const stream = await gemini.models.generateContentStream({
      model: env.GEMINI_MODEL,
      contents: messages.map(m => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] })),
      config: { systemInstruction: system, ...(task === 'research' && { tools: [{ googleSearch: {} }] }) },
    });
    for await (const chunk of stream) if (chunk.text) onText(chunk.text);
  }
}

export async function makeImage(provider, prompt) {
  if (provider === 'openai') {
    const r = await openai.images.generate({ model: env.OPENAI_IMAGE_MODEL, prompt });
    return Buffer.from(r.data[0].b64_json, 'base64');
  }
  const r = await gemini.models.generateContent({ model: env.GEMINI_IMAGE_MODEL, contents: prompt });
  const part = r.candidates?.[0]?.content?.parts?.find(p => p.inlineData);
  if (!part) throw new Error(r.text || 'No image was returned');
  return Buffer.from(part.inlineData.data, 'base64');
}

export async function makeVideo(prompt) {
  const r = await gemini.interactions.create({
    model: env.GEMINI_VIDEO_MODEL, input: prompt, response_format: { type: 'video' },
  });
  if (!r.output_video?.data) throw new Error('No video data was returned');
  return Buffer.from(r.output_video.data, 'base64');
}
