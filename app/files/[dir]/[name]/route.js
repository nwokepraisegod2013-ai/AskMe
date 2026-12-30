import { readFile } from 'node:fs/promises';
import path from 'node:path';

const types = { '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };

export async function GET(_request, { params }) {
  const { dir, name } = await params;
  const file = path.basename(name);
  if (!/^[0-9a-f-]{36}$/.test(dir)) return new Response('Not found', { status: 404 });
  try {
    const data = await readFile(path.join(process.cwd(), 'generated', dir, file));
    const type = types[path.extname(file)];
    return new Response(data, { headers: {
      'Content-Type': type || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      ...(!type && { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file)}` }),
    } });
  } catch { return new Response('Not found', { status: 404 }); }
}
