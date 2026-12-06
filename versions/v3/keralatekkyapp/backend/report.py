#!/usr/bin/env python3
"""Storage + export helpers shared by the API server and the crawler.

  jobs_store.json   every job found so far (single source of truth)
  meta.json         per-source result of the last sync (shown in the UI)
  jobs.csv/.xlsx    rebuilt after each run (admin download)
"""
import csv, json, os, re, sys
from datetime import date, datetime, timezone
from pathlib import Path

import categories

STORE, META = "jobs_store.json", "meta.json"
CSV_FILE, XLSX_FILE = "jobs.csv", "jobs.xlsx"
COLS = ["Title", "Company", "Source", "Categories", "Location", "Posted", "Closes", "Status",
        "Days left", "Experience", "HR email", "HR phone", "Link", "First seen"]


def utcnow():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def parse_date(s):
    """'21-11-2026', '21 Dec 2026' or '26,Dec 2026' -> '2026-12-21' (or '')."""
    s = re.sub(r"\s+", " ", (s or "").replace(",", " ")).strip()
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d %b %Y", "%d %B %Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(s, fmt).date().isoformat()
        except ValueError:
            pass
    return ""


def _read(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def _write(path, obj):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, path)


def load_store(path=STORE, forget=False):
    if forget or not os.path.exists(path):
        return {}
    jobs = _read(path, {}).get("jobs", {})
    return jobs if isinstance(jobs, dict) else {}


def save_store(store, path=STORE):
    _write(path, {"version": 2, "updated": utcnow(), "jobs": store})


def load_meta():
    return _read(META, {})


def save_meta(meta):
    _write(META, meta)


def store_updated(path=STORE):
    return _read(path, {}).get("updated", "") if os.path.exists(path) else ""


DEFAULT = {"title": "", "company": "", "source": "", "location": "", "posted": "", "closes": "",
           "exp": "", "emails": [], "phones": [], "url": "", "first_seen": "", "last_seen": "",
           "active": True}


def normalised(store, only_active=False):
    """Complete job dicts (every field present, categories tagged), newest first."""
    jobs = []
    for key, j in store.items():
        r = dict(DEFAULT)
        r.update({k: v for k, v in j.items() if k in DEFAULT or k in ("posted_iso", "closes_iso")})
        if only_active and not r["active"]:
            continue
        r["id"] = key
        r["posted_iso"] = r.get("posted_iso") or parse_date(r["posted"]) or (r["first_seen"] or "")[:10]
        r["closes_iso"] = r.get("closes_iso") or parse_date(r["closes"])
        r["cats"] = categories.categorize(r["title"])
        jobs.append(r)
    jobs.sort(key=lambda r: (r["posted_iso"] or "", r["title"]), reverse=True)
    return jobs


def days_left(job, today=None):
    if not job["closes_iso"]:
        return None
    return (date.fromisoformat(job["closes_iso"]) - (today or date.today())).days


def _hidden_sources(meta):
    hidden = set()
    for name, status in meta.items():
        if not isinstance(status, dict):
            continue
        if name.lower() == "rakuten":
            if status.get("status_code") != 200:
                hidden.add(name)
        elif status.get("ok") is False:
            hidden.add(name)
    return hidden


def companies(store):
    """Companies with at least one HR e-mail, for the Apply page. Most jobs first."""
    out = {}
    hidden = _hidden_sources(load_meta())
    for j in normalised(store, only_active=True):
        if j["source"] in hidden or not j["emails"] or not j["company"]:
            continue
        c = out.setdefault(j["company"].strip(), {"name": j["company"].strip(), "emails": [],
                                                  "source": j["source"], "jobs": 0})
        c["jobs"] += 1
        for e in j["emails"]:
            if e not in c["emails"]:
                c["emails"].append(e)
    return sorted(out.values(), key=lambda c: (-c["jobs"], c["name"].lower()))


def public_payload(store):
    """What the web app downloads: only fields it displays."""
    keep = ("id", "title", "company", "source", "location", "posted_iso", "closes_iso", "exp",
            "emails", "phones", "url", "cats")
    meta = load_meta()
    hidden = _hidden_sources(meta)
    jobs = [{k: j[k] for k in keep} for j in normalised(store, only_active=True)
            if j["source"] not in hidden and (days_left(j) is None or days_left(j) >= 0)]
    return {"generated": utcnow(), "count": len(jobs),
            "sources": meta, "jobs": jobs}


# ---------------------------------------------------------------- exports ----
def row_values(job):
    dl = days_left(job)
    return [job["title"], job["company"], job["source"], ", ".join(job["cats"]), job["location"],
            job["posted_iso"], job["closes_iso"], "Closed" if dl is not None and dl < 0 else "Open",
            "" if dl is None else dl, job["exp"], "; ".join(job["emails"]), "; ".join(job["phones"]),
            job["url"], (job["first_seen"] or "")[:10]]


def write_csv(store, path=CSV_FILE):
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f, quoting=csv.QUOTE_ALL)
        w.writerow(COLS)
        for j in normalised(store):
            w.writerow(row_values(j))


def write_xlsx(store, path=XLSX_FILE):
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Font, PatternFill
        from openpyxl.utils import get_column_letter
    except ImportError:
        return False
    wb = Workbook()
    ws = wb.active
    ws.title = "Jobs"
    ws.append(COLS)
    widths = [44, 30, 12, 20, 24, 12, 12, 9, 9, 12, 34, 18, 12, 12]
    for c, w in enumerate(widths, 1):
        cell = ws.cell(row=1, column=c)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="134E3F")
        cell.alignment = Alignment(horizontal="center", vertical="center")
        ws.column_dimensions[get_column_letter(c)].width = w
    for job in normalised(store):
        ws.append(row_values(job))
        r = ws.max_row
        if job["url"]:
            ws.cell(row=r, column=13).hyperlink = job["url"]
            ws.cell(row=r, column=13).value = "Open job"
    ws.freeze_panes = "A2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(COLS))}{max(ws.max_row, 2)}"
    wb.save(path)
    return True


def write_all(store, folder="."):
    p = lambda name: str(Path(folder) / name)
    save_store(store, p(STORE))
    write_csv(store, p(CSV_FILE))
    out = {"csv": p(CSV_FILE), "json": p(STORE)}
    if write_xlsx(store, p(XLSX_FILE)):
        out["xlsx"] = p(XLSX_FILE)
    return out


if __name__ == "__main__":
    st = load_store()
    if not st:
        sys.exit("No jobs_store.json found (or it is empty). Run a search first.")
    print("Written: " + ", ".join(write_all(st).values()))
