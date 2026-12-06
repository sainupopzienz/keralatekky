# Kerala Tech Jobs

Technopark, Infopark and Rakuten openings in one place, grouped by role family, with HR emails, careers-search links
for 17 big employers, and an "apply by email" page that pre-fills the email to HR.

```
browser ── nginx (React build) ── /api ──► api (Python: cached JSON + crawler, runs every 12 h)
                                            ├─ Infopark   (plain HTTP, HTML table)
                                            ├─ Technopark (headless Chromium, JavaScript site)
                                            └─ Rakuten    (Workday JSON API)
```

## Architecture and technology

### Overview

The app has three parts. A **React single-page app** (built to static files) is served by **nginx**. nginx also forwards
`/api/*` to a small **Python service** that does two jobs: it answers API requests from a pre-built cache, and it runs a
**crawler** on a schedule. Visitors never trigger crawling, so traffic cannot overload the sources or the server.

```
                         ┌────────────────────────── Docker Compose ───────────────────────────┐
 Browser ──HTTP──►  web (nginx 1.27)                                                            │
 (React SPA,          ├─ /            static React build (index.html, hashed JS/CSS, cached 1y)  │
  hash routes,        └─ /api/*  ──►  api (Python 3 standard-library HTTP server, port 8765)     │
  localStorage)                        ├─ API layer   cached + gzipped JSON, ETag, rate limit    │
                                       ├─ Scheduler   thread: sync every REFRESH_HOURS           │
                                       ├─ Runner      starts the crawler as a separate process   │
                                       └─ Crawler (job_agent.py)                                 │
                                             ├─ Infopark    requests + BeautifulSoup (HTML table)│
                                             ├─ Technopark  Playwright + Chromium (JS site)      │
                                             └─ Rakuten     requests (Workday JSON API)          │
                                                    │ writes                                     │
                                                    ▼                                            │
                                       Docker volume /data:  jobs_store.json · meta.json         │
                                                             jobs.csv · jobs.xlsx                │
                         └──────────────────────────────────────────────────────────────────────┘
```

### Technology stack

| Layer | Technology | Why it is used |
|---|---|---|
| UI framework | **React 18** + **TypeScript 5** | Typed components; small runtime |
| Build tool | **Vite 7** | Fast builds, dev server with `/api` proxy |
| Styling | **Tailwind CSS 3** (+ PostCSS, Autoprefixer) | Utility classes; shared button/chip styles in `index.css` |
| Icons / fonts | **lucide-react**; **Fraunces** (headings) and **Inter** (text) via Google Fonts | Consistent icons; readable type |
| Routing | Own ~30-line hash router (`#/jobs`, `#/apply?...`) | No router library, works on any static host |
| State | React hooks only (`useState`, `useMemo`, `useDeferredValue`) + `localStorage` | No state library needed at this size |
| Code quality | **ESLint 9** (+ typescript-eslint, react-hooks) and `tsc` | `npm run lint`, `npm run typecheck` |
| Web server | **nginx 1.27 (alpine)** | Serves static files, gzip, caching headers, reverse proxy to the API |
| API / service | **Python 3**, standard library only (`http.server`, `threading`, `subprocess`, `gzip`, `hashlib`) | No framework to install or patch; tiny memory use |
| HTML crawling | **requests** + **BeautifulSoup 4** | Infopark pages and job detail pages |
| JavaScript sites | **Playwright 1.48** + Chromium | Technopark builds its list with JavaScript |
| JSON sources | **requests** (Workday `cxs` endpoint) | Rakuten needs no browser |
| Exports | **openpyxl** | Optional Excel download |
| Packaging | **Docker** + **Docker Compose** (`node:20-alpine` build stage, `nginx:1.27-alpine`, `mcr.microsoft.com/playwright/python:v1.48.0-jammy`) | One command to run everything |
| Tests | Python `unittest` (fake sites + real API process) | `backend/tests/test_backend.py` |

### Frontend

* **Single-page app**, four pages (Jobs, Companies, Apply, Founder) chosen by `App.tsx` from the URL hash.
* **Data flow:** `useJobs` loads `GET /api/jobs` once and keeps the result in React state and in `localStorage` (instant first paint on the next visit). All searching, role-family filtering, counting and sorting happen **in the browser** on that one list, so filters respond instantly and cost the server nothing.
* **Performance:** list rendering is paged (24 cards at a time), search input uses `useDeferredValue`, job cards are memoised. Build is about 63 KB of gzipped JavaScript.
* **Safety:** links from scraped data are only rendered if they are `http(s)`; email addresses are validated before building a `mailto:` link; external links use `rel="noopener noreferrer"`.
* **Resilience:** if the API is unreachable and nothing is cached, sample data and a visible banner are shown; if a source failed on the last sync, a banner names it.
* **Accessibility:** labelled form fields, `aria-pressed` on filter chips, live regions for status messages, keyboard focus styles, reduced-motion support.
* **Role dropdown on Apply:** built from the selected company's open jobs (from the same `/api/jobs` data); employers without listings offer role families.
* **Employers list** (`lib/employers.ts`) is static data: careers-search URL templates for the 17 companies.

### Backend

* **`server.py`** (API): one process, one thread per request.
  * `GET /api/jobs` serves a **pre-serialised, gzipped JSON** rebuilt only when `jobs_store.json` changes. It sends an **ETag** and `Cache-Control: no-cache`, so browsers re-check on each visit and get a tiny `304` when nothing changed, while a finished sync is never hidden behind a stale copy.
  * `POST /api/refresh` is public but **globally throttled** (`REFRESH_COOLDOWN_MIN`), so no number of visitors can start more than one crawl per cooldown.
  * **Per-IP rate limit** on every route; request-size limit on POST; constant-time admin-token comparison.
  * **Scheduler thread** starts a sync at boot if data is stale, then every `REFRESH_HOURS`.
  * The crawler runs as a **separate subprocess** with a watchdog (`MAX_RUN_MINUTES`), so a hung browser can never block the API; its output is forwarded to `docker compose logs api`.
* **`job_agent.py`** (crawler):
  1. For each source in `SOURCES`, list every job (Infopark: pages of an HTML table; Technopark: rendered page, following pagination links and "Load more" buttons; Rakuten: Workday JSON in pages of 20).
  2. For **new** jobs only, open the detail page (4 parallel plain requests; Chromium only as a capped fallback) and extract HR email, phone and experience.
  3. Save to `jobs_store.json`. A source that returns nothing never deactivates existing jobs, and its failure is recorded in `meta.json`.
* **`categories.py`**: rule-based role-family tagging from the job title (regular expressions; one job can belong to several families).
* **`report.py`**: storage helpers, public payload (hides closed jobs), per-source status, CSV/Excel export.

### Data model

There is **no database**: one JSON file is the single source of truth (simple, free to host, easy to back up or inspect).

```jsonc
// jobs_store.json  ->  { "version": 2, "updated": "<UTC time>", "jobs": { "<job url>": { ... } } }
{
  "url": "https://...", "title": "DevOps Engineer", "company": "Acme", "source": "Infopark",
  "location": "Kochi, Kerala", "posted_iso": "2026-12-01", "closes_iso": "2026-12-31",
  "exp": "3-5 yrs", "emails": ["careers@acme.com"], "phones": ["+91 9xxxxxxxxx"],
  "first_seen": "...", "last_seen": "...", "active": true
}
// meta.json  ->  { "Infopark": { "count": 394, "ok": true, "error": "", "at": "...", "seconds": 150 }, ... }
```

The browser receives a trimmed version (no internal fields) plus the computed `cats` (role families) per job.

### API reference

| Route | Access | Purpose |
|---|---|---|
| `GET /healthz` | public | Liveness probe (does no work) |
| `GET /api/health` | public | Job count, last update, per-source sync result, refresh state |
| `GET /api/jobs` | public | All open jobs (gzip + ETag) |
| `GET /api/companies` | public | Companies that published an HR email |
| `POST /api/refresh` | public, throttled | Start a sync if none ran recently |
| `GET /api/status` | admin token | Crawler log and progress |
| `POST /api/run`, `POST /api/stop` | admin token | Start (modes `new`/`all`/`fresh`, optional `sources`) or stop a crawl |
| `GET /api/export/xlsx`, `/api/export/csv` | admin token | Download jobs |

### Security and privacy notes

* No accounts and no user data on the server; the Apply page stores only name, phone, role and note in the visitor's own browser.
* Admin routes are disabled unless `ADMIN_TOKEN` is set.
* The crawler reads only public pages, identifies itself with a bot user-agent, waits between pages and fetches each job page once.
* Always confirm job details on the employer's own site; listings are copied from public pages.

## 1. Run it

```bash
cp .env.example .env            # optional, everything has a default
docker compose up -d --build
# open http://localhost:8080   (first sync starts ~5 s after boot and takes a few minutes)
docker compose logs -f api      # crawler output appears as "[crawler] ..." lines
```

Local dev (no Docker): `cd backend && python3 server.py` (port 8765), then `npm install && npm run dev`. Vite proxies `/api`.

After changing code, rebuild only what you touched. Saved jobs live in a Docker volume and survive rebuilds:

| You changed | Run |
|---|---|
| anything in `src/`, `index.html`, `public/`, `tailwind.config.js` | `docker compose up -d --build web` |
| anything in `backend/` | `docker compose up -d --build api` |
| `.env` or `docker-compose.yml` | `docker compose up -d` |

## 2. File map: what lives where

### Frontend (`src/`)

| File | What it does |
|---|---|
| `App.tsx` | Page switcher, loads jobs once, builds the header status text |
| `pages/JobsPage.tsx` | Hero, search, role chips + counts, source/sort filters, job grid, "Refresh jobs" |
| `pages/CompaniesPage.tsx` | Technopark/Infopark cards (`PARKS` list), role picker, the 17 employer cards |
| `pages/ApplyPage.tsx` | Company picker, role dropdown, HR email, mail buttons, email text (`buildMail`) |
| `pages/FounderPage.tsx` | Founder page text and LinkedIn link (`LINKEDIN` constant) |
| `components/JobCard.tsx` | One job card; source colours (`SOURCE_TINT`) |
| `components/Header.tsx` / `Footer.tsx` | Top bar + nav (`NAV` list) / footer text |
| `lib/categories.ts` | The role chips: id, label, icon, search phrase used for employer careers links |
| `lib/employers.ts` | The 17 big employers shown on Companies (add more here, see section 3) |
| `lib/profile.ts` | Remembers name/phone/note in the browser (localStorage) |
| `lib/api.ts` | Calls the API (`VITE_API_URL` if the API is on another domain) |
| `lib/useJobs.ts` | Loads jobs, local cache, refresh + polling |
| `lib/demo.ts` | Sample jobs shown only when the API is unreachable and nothing is cached |
| `lib/format.ts`, `lib/route.ts` | Date helpers + link safety; tiny `#/page` router |
| `tailwind.config.js`, `index.css`, `index.html` | Colours, fonts, shared button/chip styles, page title/description |

### Backend (`backend/`)

| File | What it does |
|---|---|
| `job_agent.py` | The crawler: `SOURCES` list, page parsers, HR email/phone extraction |
| `categories.py` | Job title -> role family rules (`RULES`) |
| `report.py` | Store, per-source status, public payload, CSV/Excel export |
| `server.py` | API, cache, rate limit, scheduler, throttled refresh, admin routes |
| `tests/test_backend.py` | Offline tests (fake sites) |
| `requirements.txt` | `playwright==1.48.0` must equal the Docker image tag in `Dockerfile` |

### Deployment
`docker-compose.yml` (services, memory limits, env), `.env.example`, `Dockerfile.web` + `nginx/default.conf` (web), `backend/Dockerfile` (api).

## 3. How to change things

### Add a company to the Companies page (link-out, 2 minutes)
Edit `src/lib/employers.ts` and add one object to `EMPLOYERS`:

```ts
{ id: 'capgemini', name: 'Capgemini', kind: 'MNC',            // 'MNC' or 'Product'
  places: 'Trivandrum · Bangalore',
  blurb: 'One line about the company.',
  careers: 'https://www.capgemini.com/in-en/careers/',       // careers home
  search: 'https://www.capgemini.com/in-en/careers/join-capgemini/job-search/?search={q}',  // {q} = role; null if the site has no search URL
  roles: ['devops', 'data', 'qa'] }                           // chips on the card; ids from lib/categories.ts, [] if search is null
```
To get the `search` URL: open the company's careers site, search for "devops", copy the address and replace `devops` with `{q}`.
It then appears automatically on Companies (role picker included) and in the Apply company list.
Rebuild: `docker compose up -d --build web`.

### Add a company whose jobs are listed inside the app (auto-synced)
Works for any employer on **Workday** (careers URL looks like `https://NAME.wd1.myworkdayjobs.com/en-US/SITE`).
1. In `backend/job_agent.py` add to `SOURCES`:
   ```python
   {"name": "Acme", "kind": "workday", "render": False, "details": False,
    "host": "acme.wd3.myworkdayjobs.com", "tenant": "acme", "site": "AcmeCareers",
    "company": "Acme", "location": "India"},
   ```
   (`host` = domain of the URL, `tenant` = the part before `.wd`, `site` = last part of the URL.)
2. In `src/lib/employers.ts` add the employer with `synced: 'Acme'` (same text as `name` above). Its card then shows "View N open roles here".
3. Optional colour for its job cards: `SOURCE_TINT` in `components/JobCard.tsx`.
4. Rebuild both: `docker compose up -d --build`, then test with
   `docker compose exec -w /data api python3 /app/job_agent.py --sources acme`.

For a non-Workday site, add a `SOURCES` entry with `"kind": "rows"` (HTML table) or `"cards"` (card list), a `url` containing `{n}` for the page number, and a `hint` (text that every job link contains). Set `"render": True` if the site needs JavaScript (uses Chromium). You may need to adjust `parse_rows`/`parse_cards` for its layout; the crawler saves `debug_<name>.html` when it finds nothing.

### Add or change a Kerala tech park card
`PARKS` list at the top of `src/pages/CompaniesPage.tsx` (text + the source name). The crawler side is the `SOURCES` entry above.

### Add or change a role family (the chips)
Two places, same `id` in both:
1. `backend/categories.py` - add a line to `RULES`: `("cloud-arch", r"cloud architect|solutions architect")` (regex on the lower-cased job title).
2. `src/lib/categories.ts` - add `{ id: 'cloud-arch', label: 'Cloud architect', icon: Cloud, query: 'cloud architect' }` (icons: https://lucide.dev, import at the top).
Add a case to `tests/test_backend.py`, run the tests, rebuild both.
Titles that match nothing only show under "All roles".

### Change how often jobs refresh
`.env`: `REFRESH_HOURS` (0 = never automatic), `REFRESH_COOLDOWN_MIN` (minimum gap, also limits the public Refresh button). Then `docker compose up -d`.

### Change the email people send
`buildMail()` in `src/pages/ApplyPage.tsx` (subject and body). 

### Change the look
Colours/fonts: `tailwind.config.js` (`forest`, `paper`, `ink`, fonts) and the font link in `index.html`. Headline texts: `JobsPage.tsx` (hero), `CompaniesPage.tsx`, `FounderPage.tsx`. Shared button/chip styles: `index.css`.

### Change which jobs are hidden / kept
`report.py` -> `public_payload` hides jobs past their closing date. Jobs no longer listed by their site are marked inactive by `job_agent.py` (only when that source returned something, so a broken site never wipes your list).

## 4. About attaching a resume
The Apply page does not handle resumes: a browser mail link (`mailto:`) cannot carry files, and Gmail on the web cannot take
attachments from a link. The page opens your mail app (or Gmail compose) with the address, subject and message filled in;
attach your resume there before sending. (A resume upload and an `.eml` draft feature existed in an earlier version and was removed on purpose.)

## 5. Free-tier friendly
* Visitors never trigger crawling; `/api/jobs` is a pre-built, gzipped JSON the browser re-checks with an ETag (a 304 costs almost nothing).
* The crawler runs at most every `REFRESH_HOURS`; "Refresh jobs" is globally throttled; per-IP rate limit.
* Chromium runs only for Technopark and only during a sync; known jobs are not re-fetched.
* Idle footprint: one small Python process + nginx. No AI model.
* If Chromium is too heavy: `--sources infopark,rakuten`, or run `python3 job_agent.py` from a cron/GitHub Action.

## 6. Admin and troubleshooting
* Admin routes are off unless `ADMIN_TOKEN` (16+ chars) is set in `.env`: `/api/status` (crawl log), `/api/run`, `/api/stop`, `/api/export/xlsx|csv`. Visitors never need it.
* `/api/health` (public) shows the last result of each source; the UI shows a banner when one fails.
* Run a crawl by hand and watch it: `docker compose exec -w /data api python3 /app/job_agent.py --debug`
  (`--sources technopark` for one site, `--all` to re-read every job page, `--forget` to start empty).
* SSL certificate errors in the log (corporate proxy such as Zscaler): set `INSECURE_TLS=1` in `.env`, then `docker compose up -d`.
* Technopark "Sync issue": needs Chromium; `playwright` in `requirements.txt` must equal the image tag in `backend/Dockerfile` (both 1.48.0). If it connects but finds 0 jobs, read `/data/debug_Technopark.html`.
* Changed a job but the page still shows the old list: hard refresh (Ctrl+F5).
* Banner "`<source>` could not be read ... 429 Too Many Requests": the source's website briefly rate-limited the crawler. The crawler now waits and retries (honouring `Retry-After`), keeps the jobs it already read ("partial") and never marks existing jobs inactive after an incomplete read. Just press **Refresh jobs** again later; avoid running several crawls at once (for example a local copy and a hosted copy at the same moment).

## 7. Tests
```bash
cd backend && python3 -m unittest discover -s tests -v     # crawler vs fake sites, categories, API
npm run typecheck && npm run lint && npm run build
```

## 8. How frontend and backend talk, and deploying them separately

### How they talk today (one address, nothing to configure)
The browser only ever calls **relative** paths such as `/api/jobs`. nginx (the `web` container) serves the website and forwards
`/api/*` to the Python service:

```
Browser ── https://yoursite.com/            ──► nginx: static React files
        └─ https://yoursite.com/api/jobs    ──► nginx ──► http://api:8765/api/jobs   (Docker-internal name "api")
```
* No backend URL is written in the frontend code, and no frontend URL is stored in the backend.
* The only place the "backend address" exists is `proxy_pass http://api:8765;` in `nginx/default.conf`.
* Same address means no CORS problems. In local development Vite does the same job (`vite.config.ts`, env `API_PROXY`, default `http://127.0.0.1:8765`).

### The two settings that connect them when they are on different domains

| Side | Setting | Where | Meaning |
|---|---|---|---|
| Frontend | `VITE_API_URL` | **build-time** env var, read in `src/lib/api.ts` | Public URL of the API, e.g. `https://api.example.com` (no trailing slash) |
| Backend | `CORS_ORIGINS` | env var, read in `backend/server.py` | Exact origin(s) of the website allowed to call the API, e.g. `https://jobs.example.com` |

That is all: no source file needs editing. Important details:
* `VITE_API_URL` is baked into the JavaScript **when the site is built**. Changing it later needs a **rebuild/redeploy of the frontend**.
* `CORS_ORIGINS` must match the browser's address bar exactly: scheme + host (+ port), **no path, no trailing slash**. List both
  `https://jobs.example.com,https://www.jobs.example.com` if both work. Without it the browser blocks the calls (you will see "CORS" errors in the console) while `curl` still works.
* The backend never needs the frontend URL for anything else (no redirects, no emails).
* Also set `TRUST_PROXY=1` on the backend (it sits behind the host's proxy), so the rate limit is per visitor instead of one shared bucket.

### Recommended layout: static site + API on their own domains

Example: website `https://jobs.example.com`, API `https://api.example.com`.

**Step 1: deploy the backend (API + crawler)**
1. Create a **Docker web service** from this repo with **root/context `backend/`** (it uses `backend/Dockerfile`). On Render: New -> Web Service -> Docker -> Root Directory `backend`.
2. Add a **persistent disk** mounted at `/data` and set `DATA_DIR=/data` (otherwise saved jobs are lost on every restart).
3. Environment variables:
   ```
   DATA_DIR=/data
   TRUST_PROXY=1
   CORS_ORIGINS=https://jobs.example.com,https://www.jobs.example.com
   REFRESH_HOURS=12
   ADMIN_TOKEN=            # optional, 16+ chars
   ```
   The container already listens on `0.0.0.0` and uses the `PORT` the host provides (Render sets it automatically).
4. Health check path: `/healthz`. Add the custom domain `api.example.com` and create the DNS record the host shows (a CNAME).
5. Open `https://api.example.com/api/health` in a browser: you should see JSON. The first sync starts ~5 seconds after boot.

**Step 2: deploy the frontend (static site)**
1. Create a **Static Site** from the same repo (root = project folder). Build command: `npm ci && npm run build`. Publish directory: `dist`.
2. Environment variable (must exist **before** the build): `VITE_API_URL=https://api.example.com`
   (Alternative: put that line in a file `.env.production` in the project root.)
3. No rewrite rules are needed: the app uses `#/page` routes.
4. Add the custom domain `jobs.example.com` (+ DNS record), open it, and check the browser console shows no CORS errors.

**Step 3: if something is off**
| Symptom | Cause / fix |
|---|---|
| Banner "Showing sample roles ... could not be reached" | Wrong `VITE_API_URL` (typo, `http` vs `https`, trailing path) or backend down. Fix and **rebuild** the frontend |
| Console: "blocked by CORS policy" | `CORS_ORIGINS` missing/not exact (www vs non-www, trailing slash). Fix on the backend, redeploy |
| Jobs vanish after a restart | No persistent disk on `/data` |
| Everyone gets 429 "too many requests" | `TRUST_PROXY=1` not set on the backend |
| Works on desktop, "Refresh jobs" fails | The backend must allow `POST` from your origin: same `CORS_ORIGINS` fix |

### Worked example: `keralatekky.sainu.xyz` (website) + `keralatekkyapi.sainu.xyz` (API) on one server

Nothing in the source code changes. You edit `.env`, enable one line in `docker-compose.yml`, set up DNS + HTTPS, and rebuild.

**1. `.env`** (project folder, next to `docker-compose.yml`)
```
VITE_API_URL=https://keralatekkyapi.sainu.xyz
CORS_ORIGINS=https://keralatekky.sainu.xyz
```
* `VITE_API_URL`: baked into the website at build time so it calls the API domain directly. `https`, no trailing slash, no path.
* `CORS_ORIGINS`: the website's exact address, no trailing slash. Add `https://www.keralatekky.sainu.xyz` after a comma if that address also works.
* `TRUST_PROXY=1` is already set inside the backend image; you do not add it.

**2. `docker-compose.yml`**: under the `api:` service, uncomment (so the host's nginx can reach the API):
```yaml
    ports:
      - "127.0.0.1:8765:8765"
```
The `web` service is already published on port 8080.

**3. DNS**: at your DNS provider create two **A records** pointing to the server's IP address:
`keralatekky` and `keralatekkyapi` (under `sainu.xyz`).

**4. HTTPS in front of the containers** (on the server; the website is HTTPS, so an HTTP-only API would be blocked by the browser).
With nginx installed on the host, create `/etc/nginx/conf.d/keralatekky.conf`:
```nginx
server {
    server_name keralatekky.sainu.xyz;
    location / {
        proxy_pass http://127.0.0.1:8080;          # the web container
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
server {
    server_name keralatekkyapi.sainu.xyz;
    location / {
        proxy_pass http://127.0.0.1:8765;          # the api container
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```
Then `sudo nginx -t && sudo systemctl reload nginx` and add certificates:
`sudo certbot --nginx -d keralatekky.sainu.xyz -d keralatekkyapi.sainu.xyz`
(Caddy or a cloud load balancer work equally well. This host config is a template: adapt it to your server.)

**5. Rebuild and start**
```bash
docker compose up -d --build
```
`VITE_API_URL` is read only when the website is built, so rebuild whenever you change it.

**6. Check**
* `https://keralatekkyapi.sainu.xyz/api/health` shows JSON.
* `https://keralatekky.sainu.xyz` (hard refresh, Ctrl+F5) loads jobs.
* Banner "Showing sample roles": `VITE_API_URL` is wrong. Console "blocked by CORS policy": `CORS_ORIGINS` is not exact (trailing slash, `www`, `http` vs `https`).

**If the website is on a static host instead of the nginx container** (Render Static Site, Netlify, Vercel): set `VITE_API_URL` as an environment variable in that host's build settings. The backend side stays the same, and `nginx/default.conf` is not used.

**Simplest alternative:** keep only `keralatekky.sainu.xyz`. The website reaches the API at `/api` on the same domain through the existing nginx, so leave `VITE_API_URL` and `CORS_ORIGINS` empty and skip the second domain.

### Render specifics (what the logs mean)
* The API listens on the `PORT` Render provides (for example `10000`); nothing to configure. Set the service's **Health Check Path** to `/healthz`.
* `"GET / 404"` or `"HEAD / 404"` in older logs: Render's own probe asking for `/`. Harmless; the current version answers `200` there.
* `Request timed out: TimeoutError` lines: idle keep-alive connections closing. Harmless; no longer logged.
* Many `GET /api/jobs ... 304` lines: browsers re-checking the list; a `304` has no body and costs almost nothing.
* `WEB_CONCURRENCY=1` message: Render default for Python hosts; unused by this app.
* Client addresses in the log: with `TRUST_PROXY=1` the server reads `X-Real-IP`, `True-Client-IP`, `CF-Connecting-IP` or the last `X-Forwarded-For` entry. If every request still logs `127.0.0.1`, your host does not forward a client address; then all visitors share one rate-limit bucket, so raise `RATE_LIMIT_PER_MIN` (for example `600`).
* Crawler lines start with `[crawler]` in the Render logs. A free instance sleeps when idle and has no disk, so jobs are re-crawled after each wake-up.

### Alternative: keep one address using a rewrite (no CORS, no `VITE_API_URL`)
Host the frontend where you can add a rewrite/proxy rule `/api/*  ->  https://api.example.com/api/*` (Render Static Site "Rewrite" rule,
Netlify `_redirects`, Vercel `rewrites`, Cloudflare). Leave `VITE_API_URL` empty and `CORS_ORIGINS` empty. Keep `TRUST_PROXY=1` on the backend.

### Using the Docker images separately
* **Both images on one server:** `docker compose up -d --build` as before (nginx proxies to `api`). Put a TLS terminator (Caddy, Traefik, a cloud load balancer) in front of port 8080 for your domain.
* **Only the `web` image, API elsewhere:** build with the API address and remove the proxy block, otherwise nginx stops at start-up because the name `api` does not exist:
  1. `docker compose build --build-arg VITE_API_URL=https://api.example.com web` (or put `VITE_API_URL` in `.env`).
  2. Delete the whole `location /api/ { ... }` block in `nginx/default.conf`.
* **Only the `api` image, website elsewhere:** set `CORS_ORIGINS` (and `TRUST_PROXY=1`), publish port 8765 behind HTTPS.

### Choosing a host (check current plans)
* **Frontend:** any static host is enough (Render Static Site, Netlify, Vercel, Cloudflare Pages, GitHub Pages); free tiers are fine.
* **Backend:** needs a **disk** and, for Technopark, about **1 GB RAM** while Chromium runs. As far as I know, Render's free web service has 512 MB RAM, no persistent disk, and sleeps when idle; on such a plan jobs are lost on each wake-up and Chromium may run out of memory. Use a paid instance with a disk, or a small VM/Fly.io/Oracle Cloud instance, or run with `--sources infopark,rakuten` to skip Chromium.
