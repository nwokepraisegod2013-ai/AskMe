'use client';
import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

const MODES = ['auto', 'chat', 'research', 'files', 'image', 'video'];
const PROVIDERS = [['openai', 'ChatGPT'], ['claude', 'Claude'], ['gemini', 'Gemini']];

function Message({ m }) {
  if (m.role === 'user') return <div className="msg user"><div>{m.content}</div></div>;
  const shown = m.content.replace(/<<<FILE (.+?)>>>[\s\S]*?(<<<END>>>|$)/g, '\n*Preparing $1*\n');
  return (
    <div className="msg">
      <div className="who">{m.who}</div>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{shown}</ReactMarkdown>
      {m.files?.map(f => (
        <div key={f.url}>
          {f.name.endsWith('.png') && <img src={f.url} alt="Generated image" />}
          {f.name.endsWith('.mp4') && <video src={f.url} controls />}
          <a className="file" href={f.url} download={f.name}>Download {f.name}</a>
        </div>
      ))}
      {m.error && <p>{m.error}</p>}
    </div>
  );
}

export default function Askme() {
  const [chats, setChats] = useState([]);
  const [id, setId] = useState(null);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState('auto');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({});
  const [loaded, setLoaded] = useState(false);
  const end = useRef(null);
  const current = chats.find(c => c.id === id);

  useEffect(() => {
    try { setChats(JSON.parse(localStorage.getItem('askme')) || []); } catch {}
    setLoaded(true);
    fetch('/api/status').then(r => r.json()).then(setStatus).catch(() => {});
  }, []);
  useEffect(() => {
    if (loaded && !busy) try { localStorage.setItem('askme', JSON.stringify(chats.slice(0, 40))); } catch {}
  }, [chats, busy, loaded]);
  useEffect(() => { end.current?.scrollIntoView(); }, [current?.messages.length, id]);

  async function send() {
    const content = input.trim();
    if (!content || busy || !loaded) return;
    const chatId = current?.id || crypto.randomUUID();
    const before = current?.messages || [];
    const user = { role: 'user', content };
    let reply = { role: 'assistant', content: '', who: 'Working…', files: [] };
    const chat = { id: chatId, title: current?.title || content.slice(0, 40) };
    const update = () => setChats(all => {
      const next = { ...chat, messages: [...before, user, reply] };
      return all.some(c => c.id === chatId) ? all.map(c => (c.id === chatId ? next : c)) : [next, ...all];
    });
    update(); setId(chatId); setInput(''); setBusy(true);
    try {
      const messages = [...before, user].filter(m => m.content).slice(-20)
        .map(({ role, content }) => ({ role, content }));
      const res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages, mode }) });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = (buffer + value).split('\n');
        buffer = lines.pop();
        for (const line of lines.filter(Boolean)) {
          const e = JSON.parse(line);
          reply = { ...reply,
            who: e.provider ? `${e.provider}, ${e.task}` : reply.who,
            content: reply.content + (e.text || ''),
            files: e.file ? [...reply.files, e.file] : reply.files,
            error: e.error || reply.error };
        }
        update();
      }
    } catch (e) { reply = { ...reply, error: e.message }; update(); }
    setBusy(false);
  }

  return (
    <div className="app">
      <aside>
        <h1>Askme</h1>
        <button onClick={() => !busy && setId(null)}>New chat</button>
        <div id="history">
          {chats.map(c => <button key={c.id} className={c.id === id ? 'on' : ''} onClick={() => !busy && setId(c.id)}>{c.title}</button>)}
        </div>
        <div id="status">{PROVIDERS.map(([k, n]) => `${n}: ${status[k] ? 'connected' : 'no key'}`).join('\n')}</div>
      </aside>
      <main>
        <div id="chat">
          {current ? current.messages.map((m, i) => <Message key={i} m={m} />) : <div className="empty">What can I help you with?</div>}
          <div ref={end} />
        </div>
        <div className="composer">
          <textarea rows={2} value={input} aria-label="Message" placeholder="Askme anything, or request a document, image or video"
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <div className="row">
            <select value={mode} onChange={e => setMode(e.target.value)} aria-label="Task type">
              {MODES.map(x => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}
            </select>
            <button id="send" onClick={send} disabled={busy}>Send</button>
          </div>
        </div>
      </main>
    </div>
  );
}
