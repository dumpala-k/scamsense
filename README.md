# 🛡️ ScamSense: can you spot the scam?

**A free daily game that trains people to recognise scam texts, emails, DMs and phone calls, plus an AI checker for real suspicious messages.**

▶️ **Play:** https://dumpala-k.github.io/scamsense/

Online fraud is one of the fastest-growing crimes, and it hits people who were never taught the red flags: parents,
grandparents, teenagers, new arrivals. ScamSense turns that lesson into a 2-minute daily game, the way Wordle turned vocabulary into a habit.

| | |
|---|---|
| **Daily 10** | The same 10 messages for everyone each day. Score them, then share an emoji grid (`🟩🟩🟥🟩…`). |
| **Practice** | The whole curated deck, shuffled. |
| **Endless AI mode** | Claude writes fresh, realistic scenarios on the fly (fictional brands only), so the game never runs out. |
| **Check a message** | Paste a message you actually got. Claude highlights the red flags and tells you what to do. |

After every answer, the red flags are **highlighted inside the message** with a one-line explanation and a habit to keep.

## How it works

```
web/      Static game (vanilla JS, no build step) → GitHub Pages. Works 100% offline.
server/   FastAPI + Anthropic Python SDK → /api/scenario, /api/check
tests/    API tests (Claude is mocked, so they run with no key)
```

- **Offline first.** The curated deck ships with the page, so the game works with no server and no API key.
  If the API is reachable, the AI features turn on automatically.
- **Structured outputs.** Both endpoints call Claude (`claude-opus-5-5`) with a JSON schema (`output_config.format`),
  so the frontend always gets a valid card or a valid risk report: no fragile parsing.
- **Prompt-injection aware.** Pasted messages are wrapped in `<message>` tags and treated as data only. Scam text often
  contains instructions, and the checker shouldn't obey them.
- **Safety by design.** Generated scenarios use fictional brands, 555 numbers and non-working links, and never include
  operational detail useful to a scammer. Refusals and server-side fallbacks are handled.
- **Cost control.** Per-IP hourly rate limit, input caps (4,000 characters), and low effort for scenario generation.

## Run it locally

```bash
python3 -m venv .venv
.venv/bin/pip install -r server/requirements.txt
export ANTHROPIC_API_KEY=sk-ant-...     # from console.anthropic.com
.venv/bin/uvicorn server.app:app --reload
# open http://localhost:8000
```

Just the offline game: `python3 -m http.server -d web 8000`.

Tests: `.venv/bin/pip install pytest httpx && .venv/bin/pytest -q tests`

## Deploy

1. **Game:** push to GitHub, then go to *Settings → Pages → Source: GitHub Actions*. `.github/workflows/pages.yml` publishes `web/`.
2. **AI server (optional):** deploy `server/` to any Python host (Render, Fly.io, Railway). Start command:
   `uvicorn server.app:app --host 0.0.0.0 --port $PORT`. Set `ANTHROPIC_API_KEY` and
   `SCAMSENSE_ALLOWED_ORIGINS=https://dumpala-k.github.io`, then put the server URL in `web/config.js`.

| Env var | Default | Meaning |
|---|---|---|
| `ANTHROPIC_API_KEY` | (none) | Required for AI features |
| `SCAMSENSE_MODEL` | `claude-opus-5-5` | Claude model |
| `SCAMSENSE_RATE_LIMIT` | `60` | AI requests per IP per hour |
| `SCAMSENSE_ALLOWED_ORIGINS` | `*` | CORS origins, comma-separated |

## Roadmap

- [ ] Community-submitted scam examples (moderated) to grow the deck
- [ ] "Family mode": send a round to a relative, see their score
- [ ] Translations (scams target every language)
- [ ] Classroom / workplace edition with team leaderboards (a possible paid tier for schools and companies' security training)
- [ ] Browser extension: "check this message" from the right-click menu

## Contributing

New scenarios are the easiest contribution: add an object to `web/scenarios.js`. Every `quote` in `flags` must be an
exact substring of the message, and all brands, numbers and links must be fictional.

MIT licensed. All brands, people, numbers and links in the game are fictional.
