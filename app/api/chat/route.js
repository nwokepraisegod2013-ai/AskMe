import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import JSZip from 'jszip';
import { names, chain, streamText, makeImage, makeVideo } from '@/lib/providers';
import { build } from '@/lib/files';

export const runtime = 'nodejs';

const SYSTEM = `You are a capable, honest assistant. Use clear Markdown.
When the user asks for a file (Word, Excel, PDF, PowerPoint, code, or a package), output each one exactly as:
<<<FILE name.ext>>>
content
<<<END>>>
docx and pdf: write Markdown. xlsx: CSV rows, quoting values with commas, with optional "## Sheet: Name" lines; formulas start with "=". pptx: Markdown with one "## " heading per slide. Other types: the raw file text. The app builds and zips the files, so never say you cannot create files.`;

function detect(text) {
  const t = text.toLowerCase();
  const create = /\b(create|generate|make|draw|design|produce|animate)\b/.test(t);
  if (/\b(docx?|word document|excel|xlsx|spreadsheet|pdf|powerpoint|pptx|slides|zip|package)\b/.test(t)) return 'files';
  if (create && /\b(video|animation|clip)\b/.test(t)) return 'video';
  if (create && /\b(image|picture|logo|poster|illustration|photo|flyer)\b/.test(t)) return 'image';
  if (/\b(research|analy[sz]e|investigate|study|sources|literature)\b/.test(t)) return 'research';
  return 'chat';
}

async function save(dir, name, data) {
  await mkdir(path.join('generated', dir), { recursive: true });
  await writeFile(path.join('generated', dir, name), data);
  return { name, url: `/files/${dir}/${encodeURIComponent(name)}` };
}

export async function POST(request) {
  const { messages, mode = 'auto' } = await request.json();
  if (!Array.isArray(messages) || !messages.length) return new Response(null, { status: 400 });
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = o => { try { controller.enqueue(encoder.encode(JSON.stringify(o) + '\n')); } catch {} };
  const prompt = messages.at(-1).content;
  const task = ['chat', 'research', 'files', 'image', 'video'].includes(mode) ? mode : detect(prompt);
  const dir = randomUUID();
  const errors = [];

  for (const provider of chain(task)) {
    let text = '';
    try {
      send({ provider: names[provider], task });
      const native = (task === 'image' && provider !== 'claude') || (task === 'video' && provider === 'gemini');
      if (native) {
        const data = task === 'image' ? await makeImage(provider, prompt) : await makeVideo(prompt);
        send({ file: await save(dir, task === 'image' ? 'image.png' : 'video.mp4', data) });
      } else {
        const extra = task === 'image' ? '\nNo image model is available: deliver the artwork as an SVG file and say so.'
          : task === 'video' ? '\nNo video model is available: say so, then write a storyboard and script instead.' : '';
        await streamText(provider, task, SYSTEM + extra, messages, d => { text += d; send({ text: d }); });
        const built = [];
        const zip = new JSZip();
        for (const [, raw, body] of text.matchAll(/<<<FILE (.+?)>>>\r?\n([\s\S]*?)\r?\n<<<END>>>/g)) {
          const name = path.basename(raw.trim().replaceAll('\\', '/')).replace(/[^\w.\- ]/g, '_');
          try {
            const data = await build(name, body);
            zip.file(name, data);
            built.push(await save(dir, name, data));
          } catch (e) { send({ error: `Could not build ${name}: ${e.message}` }); }
        }
        if (built.length > 1) built.push(await save(dir, 'package.zip', await zip.generateAsync({ type: 'nodebuffer' })));
        built.forEach(file => send({ file }));
      }
      return controller.close();
    } catch (e) {
      console.error(provider, e.message);
      errors.push(`${names[provider]}: ${e.message}`);
      if (text) break; // Don't mix two half-answers.
    }
  }
  send({ error: errors.join('\n') || 'No API key found. Add one to .env and restart.' });
      controller.close();
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-cache' } });
}
