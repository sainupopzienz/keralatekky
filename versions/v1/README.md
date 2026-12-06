# Kerala Tech Jobs

Technopark, Infopark and Rakuten openings in one place, grouped by role family (DevOps, SRE, Full stack, QA,
Business analyst, Digital marketing, Data, AI/ML, Security, Engineering, Product, Support, Management, Finance/HR),
with HR emails, per-company careers search for 17 big employers, and an "apply by email" page that remembers your resume.

```
browser ── nginx (React build, gzip, cache) ── /api ──► api (Python: cached JSON + crawler, every 12 h)
                                                         └─ Infopark (HTTP) · Technopark (Chromium) · Rakuten (Workday JSON)
```

## Run it

```bash
cp .env.example .env          # optional, everything has a default
docker compose up -d --build
# open http://localhost:8080   (first sync starts ~5 s after boot and takes a few minutes)
docker compose logs -f api    # watch the crawl
```

Local dev: `cd backend && python3 server.py` (port 8765), then `npm install && npm run dev` (Vite proxies `/api`).

## What the UI does

| Page | Features |
|---|---|
| Jobs | search, 14 role chips with live counts, source filter, sort, "Refresh jobs", job card -> Apply with company, role and HR email pre-filled |
| Companies | Technopark/Infopark counts; 17 employers. Pick a role (or type one) and every card gets a direct "role at company" careers-search link. Rakuten roles are listed inside the app |
| Apply | company picker, HR email auto-filled, resume upload (PDF/Word, 2 MB, stored only in your browser), `mailto:`, Gmail compose, share-with-attachment (phones/tablets), resume download |
| Founder | about page |

Mail links cannot carry attachments, so the resume is downloaded (or shared on devices that support file sharing) and you attach it.
Big employers other than Rakuten are link-outs: each has its own careers system, so their jobs are not copied into this app.

## Free-tier friendly by design

* Visitors never trigger crawling. `/api/jobs` is one pre-built, gzipped, ETag-cached JSON; browsers also keep a local copy for instant first paint.
* The crawler runs at most every `REFRESH_HOURS`. "Refresh jobs" is globally throttled by `REFRESH_COOLDOWN_MIN`, so public clicks cannot pile up crawls. Per-IP rate limit on the API.
* Chromium is used only for Technopark and only during a sync (images/fonts blocked, one shared browser). Already-known jobs are not re-fetched.
* The Ollama container (3.5 GB RAM) was removed: nothing in the new UI used its summaries.
* Idle footprint: one small Python process + nginx. If Chromium is too heavy for your host, set `REFRESH_HOURS=0` and run `python3 job_agent.py` from a cron/GitHub Action, or skip Technopark with `--sources infopark,rakuten`.

## Admin

Set `ADMIN_TOKEN` (16+ chars), then e.g. `curl -H "Authorization: Bearer $ADMIN_TOKEN" localhost:8080/api/status` (crawl log),
`POST /api/run {"mode":"all","sources":["technopark"]}`, `GET /api/export/xlsx|csv`.
The per-source result of the last sync is public at `/api/health` and shown in the UI when a source fails.

## Tests

```bash
cd backend && python3 -m unittest discover -s tests -v   # crawler against fake sites, classifier, API
npm run typecheck && npm run lint && npm run build
```

## If Technopark shows "Sync issue"

Technopark builds its list with JavaScript, so it needs Chromium.
1. `docker compose logs api | grep -i technopark` shows the reason.
2. The `playwright` pip version must equal the image tag (both 1.48.0). A mismatch fails with "Executable doesn't exist"; the old setup left it unpinned, which is the likely reason Technopark never listed.
3. If it connects but finds 0 jobs, the crawler saves `debug_Technopark.html` in the data volume and prints the first links; adjust `hint` / the parser in `job_agent.py` -> `SOURCES`.
