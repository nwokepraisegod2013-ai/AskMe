# Askme (Next.js)

## Run (Windows PowerShell)
Needs Node.js 22 or newer.

    npm install
    copy .env.example .env
    notepad .env      # paste at least one API key
    npm run dev

Open http://localhost:3000

## Who does what
| Task | First choice | Backups |
|---|---|---|
| Chat, writing, code | Claude | ChatGPT, Gemini |
| Research (web search) | ChatGPT | Gemini, Claude |
| Word, Excel, PDF, PowerPoint, zip | ChatGPT | Claude, Gemini |
| Images | Gemini | ChatGPT, then Claude (SVG drawing) |
| Video | Gemini | Storyboard only from Claude or ChatGPT |

## Before putting it online
It listens on your computer only. Add user login and rate limits first, or strangers can spend your API credit.

## Limits
PDF fonts cover Latin text only (symbols such as the naira sign may not show). Chat history stays in the browser. File uploads are not included.
