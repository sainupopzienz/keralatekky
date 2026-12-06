#!/usr/bin/env python3
"""
Job crawler for Kerala Tech Jobs.

Sources (all listed, every category - the web app does the filtering):
  infopark    plain HTTP, HTML table
  technopark  JavaScript site -> headless Chromium via Playwright (one shared browser)
  rakuten     Workday JSON API (no browser, no HTML)

For every NEW job the detail page is read to pick up the HR e-mail / phone and the
experience asked for. Known jobs only get their dates refreshed, so a normal run is
light. Results go to jobs_store.json (+ csv/xlsx) and meta.json (per-source status).

Run (inside the data folder, usually started by server.py):
    python job_agent.py                       # all sources, new jobs only
    python job_agent.py --sources technopark  # one source
    python job_agent.py --all                 # re-read every job's detail page
    python job_agent.py --forget              # clear the store first
    python job_agent.py --debug               # also save the first page of each HTML source

Env: BROWSER_CHANNEL ("bundled" in Docker), BROWSER_NO_SANDBOX=1, MAX_PAGES, REQUESTS_CA_BUNDLE
"""
import argparse, os, random, re, signal, sys, time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

import report

MAX_PAGES = int(os.environ.get("MAX_PAGES", "25"))           # result pages per HTML source
MAX_RENDERED_DETAILS = int(os.environ.get("MAX_RENDERED_DETAILS", "60"))
HEADERS = {"User-Agent": "Mozilla/5.0 (compatible; KeralaTechJobsBot/1.0; personal job board)"}

SOURCES = [
    {"name": "Infopark", "kind": "rows", "render": False, "details": True,
     "url": "https://infopark.in/companies-job?search=&page={n}",
     "hint": "/company-jobs/details/", "location": "Kochi, Kerala"},
    {"name": "Technopark", "kind": "cards", "render": True, "details": True,
     "url": "https://technopark.in/job-search?search=&type=&page={n}",
     "hint": "job-detail", "location": "Thiruvananthapuram, Kerala"},
    {"name": "Rakuten", "kind": "workday", "render": False, "details": False,
     "host": "rakuten.wd1.myworkdayjobs.com", "tenant": "rakuten", "site": "RakutenInc",
     "company": "Rakuten", "location": "Global"},
]

DATE_LINE = re.compile(r"^\d{1,2}[ ,/-]*(?:[A-Za-z]{3,9}|\d{1,2})[ ,/-]*\d{4}$")
NOISE = {"job posting", "walk-in drives", "walk-in drive", "read more", "closes", "share"}
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}")
PHONE_RE = re.compile(r"(?<!\d)(?:\+?91[\s-]*)?([6-9]\d{4}[\s-]?\d{5})(?!\d)")
PORTAL_DOMAINS = ("infopark.in", "technopark.in", "technopark.org")
EXP_RE = re.compile(r"(\d{1,2})(?:\s*(?:-|\u2013|to)\s*(\d{1,2}))?\s*(\+)?\s*(?:years|yrs|year)", re.I)


def clean(t):
    return re.sub(r"\s+", " ", t or "").strip()


def norm_url(u):
    return u.split("?")[0].rstrip("/")


INSECURE = os.environ.get("INSECURE_TLS") == "1"   # only for corporate TLS-inspecting proxies (Zscaler etc.)
if INSECURE:
    import urllib3
    urllib3.disable_warnings()


class Partial(Exception):
    """A source stopped part-way (rate limit, outage): keep what was collected, but do not treat it as complete."""

    def __init__(self, msg, jobs, status_code=None):
        super().__init__(msg)
        self.jobs = jobs
        self.status_code = status_code


def with_backoff(send, tries=5):
    """Run send() -> Response. On 429/503 wait (Retry-After, else 5/15/45/120 s) and try again."""
    for attempt in range(tries):
        r = send()
        if r.status_code in (429, 503) and attempt < tries - 1:
            try:
                wait = min(120.0, float(r.headers.get("Retry-After")))
            except (TypeError, ValueError):
                wait = min(120.0, 5 * 3 ** attempt)
            print(f"  [rate limited {r.status_code}] waiting {wait:.0f}s before retry {attempt + 1}/{tries - 1}", flush=True)
            time.sleep(wait)
            continue
        r.raise_for_status()
        return r


def fetch(url):
    return with_backoff(lambda: requests.get(url, headers=HEADERS, timeout=30, verify=not INSECURE)).text


# ------------------------------------------------------------------ browser ----
_BR = {"pw": None, "br": None, "ctx": None}


def _browser_context():
    if _BR["ctx"] is None:
        from playwright.sync_api import sync_playwright
        pw = sync_playwright().start()
        want = os.environ.get("BROWSER_CHANNEL", "").strip()   # "bundled" = Playwright's own Chromium
        channels = [None] if want == "bundled" else [want] if want else [None, "chrome", "msedge"]
        flags = ["--disable-dev-shm-usage", "--disable-gpu"]
        if (hasattr(os, "geteuid") and os.geteuid() == 0) or os.environ.get("BROWSER_NO_SANDBOX") == "1":
            flags.append("--no-sandbox")
        br, last = None, None
        for channel in channels:
            try:
                br = pw.chromium.launch(channel=channel, headless=True, args=flags)
                break
            except Exception as e:                                     # noqa: BLE001
                last = e
        if br is None:
            pw.stop()
            raise RuntimeError(f"Could not start a browser through Playwright: {last}")
        ctx = br.new_context(user_agent=HEADERS["User-Agent"],
                             ignore_https_errors=INSECURE or os.environ.get("PW_IGNORE_HTTPS_ERRORS") == "1")
        # images, fonts and video are never needed: saves bandwidth, RAM and seconds
        ctx.route("**/*", lambda r: r.abort() if r.request.resource_type in ("image", "media", "font")
                  else r.continue_())
        _BR.update(pw=pw, br=br, ctx=ctx)
    return _BR["ctx"]


MORE_RE = re.compile(r"^\s*(load|show|view|see)\s+more( jobs| results)?\s*$", re.I)


def rendered_html(url, wait_for, scrolls=15):
    """Open the page in headless Chromium so JavaScript content loads; scroll until it stops growing."""
    page = _browser_context().new_page()
    try:
        page.goto(url, wait_until="domcontentloaded", timeout=45000)
        try:
            page.wait_for_selector(wait_for, timeout=12000)
        except Exception:                                              # noqa: BLE001
            pass                                                       # empty page / no results
        last = -1
        more = page.locator("button:visible, a:visible", has_text=MORE_RE)
        for _ in range(scrolls * 2):
            n = page.locator(wait_for).count()
            try:
                if more.count():                       # "Load more" / "Show more" style paging
                    more.first.click(timeout=3000)
                    page.wait_for_timeout(900)
                    continue
            except Exception:                          # noqa: BLE001
                pass
            if n == last:
                break
            last = n
            page.mouse.wheel(0, 5000)
            page.wait_for_timeout(500)
        return page.content()
    finally:
        page.close()


def close_browser():
    if _BR["br"] is not None:
        try:
            _BR["br"].close()
            _BR["pw"].stop()
        except Exception:                                              # noqa: BLE001
            pass
        _BR.update(pw=None, br=None, ctx=None)


# ------------------------------------------------------------------ parsing ----
def parse_rows(soup, base, hint):
    """Infopark: table rows -> date | title | company | last date | Details."""
    jobs = []
    for a in soup.find_all("a", href=True):
        href = urljoin(base, a["href"])
        tr = a.find_parent("tr")
        if hint not in href or tr is None:
            continue
        cells = [clean(c.get_text(" ", strip=True)) for c in tr.find_all(["td", "th"])]
        if len(cells) >= 3:
            jobs.append({"url": href, "title": cells[1], "company": cells[2], "posted": cells[0],
                         "closes": cells[3] if len(cells) > 3 else ""})
    return jobs


def parse_cards(soup, base, hint):
    """Technopark: one card per job; card = biggest block holding exactly one job link."""
    links = {}
    for a in soup.find_all("a", href=True):
        href = urljoin(base, a["href"])
        if hint in href:
            links.setdefault(norm_url(href), (href, a))
    jobs = []
    for _, (href, a) in links.items():
        card = a
        for _ in range(8):
            parent = card.parent
            if parent is None:
                break
            n = {norm_url(urljoin(base, x["href"])) for x in parent.find_all("a", href=True)
                 if hint in urljoin(base, x["href"])}
            if len(n) > 1:
                break
            card = parent
        lines = [clean(l) for l in card.get_text("\n", strip=True).split("\n") if clean(l)]
        h = card.find(["h1", "h2", "h3", "h4", "h5", "h6"])
        title = clean(h.get_text(" ", strip=True)) if h else ""
        body = [l for l in lines if l.lower() not in NOISE and not DATE_LINE.match(l)]
        if not title and body:
            title = body[0]
        company = body[body.index(title) + 1] if title in body and body.index(title) + 1 < len(body) else ""
        dates = [l for l in lines if DATE_LINE.match(l)]
        if title:
            jobs.append({"url": href, "title": title, "company": company,
                         "posted": dates[0] if dates else "", "closes": dates[1] if len(dates) > 1 else ""})
    return jobs


def workday_posted(text):
    t = (text or "").lower()
    today = date.today()
    if "today" in t:
        return today.isoformat()
    if "yesterday" in t:
        return (today - timedelta(days=1)).isoformat()
    m = re.search(r"(\d+)\+?\s*days?", t)
    return (today - timedelta(days=int(m.group(1)))).isoformat() if m else ""


def crawl_workday(src):
    base = f"https://{src['host']}/wday/cxs/{src['tenant']}/{src['site']}/jobs"
    jobs, offset, total, status_code = [], 0, None, None
    while offset < 2000:
        body = {"appliedFacets": {}, "limit": 20, "offset": offset, "searchText": ""}
        response = None
        try:
            response = with_backoff(lambda: requests.post(base, json=body, headers={**HEADERS, "Accept": "application/json"},
                                                          timeout=30, verify=not INSECURE))
            status_code = response.status_code
            d = response.json()
        except (requests.RequestException, ValueError) as e:
            error_response = getattr(e, "response", None)
            status_code = response.status_code if response is not None else getattr(error_response, "status_code", None)
            if jobs:                                   # keep the pages already read
                raise Partial(f"{type(e).__name__} after {len(jobs)} of {total or '?'} jobs: {str(e)[:120]}",
                              jobs, status_code) from e
            raise
        total = total or d.get("total") or None        # Workday reports the total on the first page only
        posts = d.get("jobPostings") or []
        if not posts:
            break
        for p in posts:
            path = p.get("externalPath") or ""
            if not path or not p.get("title"):
                continue
            jobs.append({"url": f"https://{src['host']}/en-US/{src['site']}{path}", "title": clean(p["title"]),
                         "company": src["company"], "location": clean(p.get("locationsText")),
                         "posted": workday_posted(p.get("postedOn")), "closes": ""})
        offset += len(posts)
        if total and offset >= total:
            break
        time.sleep(1.0 + random.random() * 0.5)        # be gentle: Workday rate-limits fast clients
    return jobs, status_code


PAGE_LINK = re.compile(r"[?&](?:page|p|pg|pageno|page_no|paged)=\d+", re.I)


def page_no(u):
    m = PAGE_LINK.search(u)
    return int(re.search(r"\d+", m.group(0)).group(0)) if m else 1


def crawl_html(src, debug=False):
    """Visit page 1, then every pagination link the site shows; fall back to the next page number.

    Pages are tracked by their number (not their URL text), so '?page=2' and '&search=&page=2' count once.
    Stops when a page brings nothing new, so it works even if the site ignores unknown pages."""
    parser = parse_rows if src["kind"] == "rows" else parse_cards
    seen, jobs, done = set(), [], set()
    queue = [src["url"].format(n=1)]
    while queue and len(done) < MAX_PAGES:
        u = queue.pop(0)
        n = page_no(u)
        if n in done:
            continue
        done.add(n)
        html = rendered_html(u, f"a[href*='{src['hint']}']") if src["render"] else fetch(u)
        soup = BeautifulSoup(html, "html.parser")
        page_jobs = parser(soup, u, src["hint"])
        first = len(done) == 1
        if debug and first:
            Path(f"debug_{src['name']}.html").write_text(html, encoding="utf-8")
            print(f"  [debug] {src['name']} page 1: {len(html)} bytes, {len(page_jobs)} jobs parsed")
        fresh = [j for j in page_jobs if norm_url(j["url"]) not in seen]
        if not fresh:
            if first:
                dump_debug(src, html, u)
            continue
        for j in fresh:
            seen.add(norm_url(j["url"]))
        jobs += fresh
        print(f"  [{src['name']}] page {n}: {len(fresh)} jobs")
        queued = {page_no(q) for q in queue}
        for a in soup.find_all("a", href=True):          # follow the site's own pagination links
            h = urljoin(u, a["href"]).split("#")[0]
            if PAGE_LINK.search(h) and page_no(h) not in done and page_no(h) not in queued:
                queue.append(h)
                queued.add(page_no(h))
        if not queue:                                    # no links shown: guess the next page number
            queue.append(src["url"].format(n=max(done) + 1))
        time.sleep(0.8)
    return jobs


def dump_debug(src, html, url):
    """Zero jobs on page 1 = the site changed or blocked us: leave evidence instead of failing silently."""
    fn = f"debug_{src['name']}.html"
    Path(fn).write_text(html, encoding="utf-8")
    soup = BeautifulSoup(html, "html.parser")
    links = sorted({urljoin(url, a["href"]) for a in soup.find_all("a", href=True)})
    print(f"[!] {src['name']}: no job links matching '{src['hint']}' on {url}", file=sys.stderr)
    print(f"    saved {fn} ({len(html)} bytes). First links on the page:", file=sys.stderr)
    for h in links[:20]:
        print("     ", h, file=sys.stderr)


# ------------------------------------------------------------- job details ----
def find_contacts(soup):
    """HR e-mails and phones on the job page (the portal's own footer is ignored)."""
    foot = " ".join(f.get_text(" ") for f in soup.find_all("footer"))
    foot_emails = {e.lower() for e in EMAIL_RE.findall(foot)}
    foot_phones = {re.sub(r"\D", "", p) for p in PHONE_RE.findall(foot)}
    text = soup.get_text(" ")
    cands = EMAIL_RE.findall(text) + [a["href"][7:].split("?")[0] for a in soup.find_all("a", href=True)
                                      if a["href"].lower().startswith("mailto:")]
    emails = []
    for e in cands:
        e = e.strip().strip(".,;:").lower()
        if (not e or e in emails or e in foot_emails
                or e.endswith((".png", ".jpg", ".jpeg", ".gif", ".svg", ".webp"))
                or any(e.endswith("@" + d) or e.endswith("." + d) for d in PORTAL_DOMAINS)
                or re.match(r"(no-?reply|donotreply)@", e)):
            continue
        emails.append(e)
    emails.sort(key=lambda e: 0 if re.search(r"hr|career|recruit|job|talent|hiring", e.split("@")[0]) else 1)
    phones = []
    for p in PHONE_RE.findall(text):
        d = re.sub(r"\D", "", p)
        if d not in foot_phones and d not in phones:
            phones.append(d)
    return emails[:3], ["+91 " + p for p in phones[:2]]


def read_page(html):
    soup = BeautifulSoup(html, "html.parser")
    emails, phones = find_contacts(soup)
    for t in soup(["script", "style", "nav", "header", "footer"]):
        t.decompose()
    text = clean(soup.get_text(" ", strip=True))
    i = text.lower().find("job description")
    return (text[i: i + 4000] if i >= 0 else text[:4000]), emails, phones


def plain_detail(job):
    try:
        time.sleep(0.15)
        return read_page(fetch(job["url"]))
    except Exception:                                                  # noqa: BLE001
        return "", [], []                                              # some detail links 404


def experience(text):
    m = EXP_RE.search(text or "")
    if not m:
        return ""
    return f"{m.group(1)}-{m.group(2)} yrs" if m.group(2) else f"{m.group(1)}{'+' if m.group(3) else ''} yrs"


# -------------------------------------------------------------------- main ----
KEEP = ("url", "title", "company", "source", "location", "posted", "closes", "exp", "emails", "phones")


def to_record(j, first_seen, now):
    r = {k: j.get(k, "") for k in KEEP}
    r.update(emails=j.get("emails") or [], phones=j.get("phones") or [],
             posted_iso=report.parse_date(j.get("posted")), closes_iso=report.parse_date(j.get("closes")),
             first_seen=first_seen, last_seen=now, active=True)
    return r


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true", help="re-read detail pages of jobs already saved")
    ap.add_argument("--forget", action="store_true", help="clear saved jobs first")
    ap.add_argument("--debug", action="store_true", help="save page 1 of each HTML source")
    ap.add_argument("--sources", default="", help="comma list, e.g. technopark,infopark")
    args = ap.parse_args()
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))            # let 'finally' close the browser
    wanted = {s.strip().lower() for s in args.sources.split(",") if s.strip()}
    sources = [s for s in SOURCES if not wanted or s["name"].lower() in wanted]

    store = report.load_store(forget=args.forget)
    meta = report.load_meta()
    now = report.utcnow()
    all_found, new, ok_sources = {}, [], set()
    try:
        for src in sources:
            t0 = time.time()
            partial = False
            status_code = None
            try:
                if src["kind"] == "workday":
                    jobs, status_code = crawl_workday(src)
                else:
                    jobs = crawl_html(src, args.debug)
                err = "" if jobs else "no jobs found (site changed or blocked?)"
            except Partial as e:                                       # got some pages, then stopped
                jobs, err, partial = e.jobs, f"partial: {e}", True
                status_code = e.status_code
                print(f"[!] {src['name']}: {err}", file=sys.stderr)
            except Exception as e:                                     # noqa: BLE001
                jobs, err = [], f"{type(e).__name__}: {str(e)[:160]}"
                error_response = getattr(e, "response", None)
                status_code = getattr(error_response, "status_code", None)
                print(f"[!] {src['name']}: {err}", file=sys.stderr)
            found = {}
            for j in jobs:
                j["source"] = src["name"]
                j["render"] = src["render"]
                j["details"] = src["details"]
                j["company"] = j.get("company") or src.get("company", "")
                j["location"] = j.get("location") or src["location"]
                found[norm_url(j["url"])] = j
            if found and not partial:
                ok_sources.add(src["name"])        # only a complete read may mark missing jobs inactive
            fresh = [j for k, j in found.items() if args.all or k not in store]
            all_found.update(found)
            new += fresh
            meta[src["name"]] = {"count": len(found), "ok": bool(found) and not partial, "error": err, "at": now,
                                 "seconds": round(time.time() - t0), "status_code": status_code}
            print(f"[{src['name']}] {len(found)} jobs, {len(fresh)} to analyse"
                  + (f"  !! {err}" if err else ""))
    finally:
        close_browser()

    # detail pages: plain HTTP in parallel first, browser (serial, capped) only if still empty
    details = [j for j in new if j["details"]]
    for j in new:
        if not j["details"]:
            j.update(emails=[], phones=[], exp="")
    try:
        with ThreadPoolExecutor(max_workers=4) as pool:
            for i, (j, res) in enumerate(zip(details, pool.map(plain_detail, details)), 1):
                j["desc"], j["emails"], j["phones"] = res
                print(f"  analysing {i}/{len(details)}: {j['title'][:60]}", flush=True)
        todo = [j for j in details if j["render"] and not j["emails"] and len(j["desc"]) < 400]
        for j in todo[:MAX_RENDERED_DETAILS]:
            try:
                text, e, p = read_page(rendered_html(j["url"], "text=@", scrolls=1))
                j["desc"] = text if len(text) > len(j["desc"]) else j["desc"]
                j["emails"], j["phones"] = e, p
            except Exception:                                          # noqa: BLE001
                pass
    finally:
        close_browser()

    for j in new:
        j["exp"] = experience(j.get("desc", "")) if j["details"] else ""
        k = norm_url(j["url"])
        store[k] = to_record(j, store.get(k, {}).get("first_seen", now), now)
    analysed = {norm_url(j["url"]) for j in new}
    for k, j in all_found.items():                 # seen again: refresh dates/location only
        if k in store and k not in analysed:
            store[k].update(posted=j["posted"], closes=j["closes"], last_seen=now, location=j["location"],
                            posted_iso=report.parse_date(j["posted"]) or store[k].get("posted_iso", ""),
                            closes_iso=report.parse_date(j["closes"]))
    for k, rec in store.items():                   # still listed on the site?
        if rec.get("source") in ok_sources:
            rec["active"] = k in all_found
    report.save_meta(meta)
    paths = report.write_all(store)
    active = sum(1 for r in store.values() if r.get("active", True))
    shown = report.public_payload(store)["count"]
    print(f"\nSaved {len(store)} jobs ({active} active, {shown} open and visible on the site): " + ", ".join(Path(p).name for p in paths.values()))


if __name__ == "__main__":
    main()

