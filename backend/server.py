#!/usr/bin/env python3
"""
Kerala Tech Jobs API (standard library only).

Public, read-only (cached, gzip, rate-limited per IP):
    GET  /healthz            liveness probe (no work done)
    GET  /api/health         job count, last update, per-source sync result, refresh state
    GET  /api/jobs           all open jobs (ETag + Cache-Control, so repeat visits cost ~nothing)
    GET  /api/companies      companies that published an HR e-mail (for the Apply page)
    POST /api/refresh        start a sync; globally throttled by REFRESH_COOLDOWN_MIN, so anyone
                             can press "Refresh jobs" without being able to overload the crawler

Admin (need  Authorization: Bearer <ADMIN_TOKEN>; disabled when ADMIN_TOKEN is unset):
    GET  /api/status         crawler log tail + progress
    POST /api/run   {"mode": "new"|"all"|"fresh", "sources": ["technopark"]}
    POST /api/stop
    GET  /api/export/xlsx|csv

Environment:
    DATA_DIR              where jobs_store.json etc. live (default: this folder, "/data" in Docker)
    HOST / PORT           listen address (default 127.0.0.1:8765)
    ADMIN_TOKEN           optional, 16+ chars (API_TOKEN is accepted as an alias)
    REFRESH_HOURS         automatic sync every N hours; 0 = off (default 12)
    REFRESH_COOLDOWN_MIN  minimum minutes between syncs, however they are triggered (default 30)
    MAX_RUN_MINUTES       a crawl running longer than this is killed (default 30)
    RATE_LIMIT_PER_MIN    requests per IP per minute (default 120)
    TRUST_PROXY           1 = behind a reverse proxy (nginx, Render, Fly...): take the client IP from
                          X-Real-IP / X-Forwarded-For so the rate limit is per visitor, not per proxy
    CORS_ORIGINS          comma list of allowed browser origins, or "*" (default: same-origin only)
"""
import argparse, gzip, hashlib, hmac, json, os, re, shutil, signal, subprocess, sys, threading, time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from dotenv import load_dotenv

# Project root
ROOT = Path(__file__).resolve().parent

# Load environment variables before accessing os.environ
load_dotenv(ROOT / ".env")

# Now initialize environment-dependent paths
DATA = Path(os.environ.get("DATA_DIR") or ROOT).resolve()
DATA.mkdir(parents=True, exist_ok=True)
os.chdir(DATA)                       # report.py and the agent write their files relative to here
sys.path.insert(0, str(ROOT))
import report                        # noqa: E402

AGENT = ROOT / "job_agent.py"
CORS_ORIGINS = {o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()}
MAX_RUN_MINUTES = float(os.environ.get("MAX_RUN_MINUTES", "30"))
REFRESH_HOURS = float(os.environ.get("REFRESH_HOURS", "12"))
COOLDOWN_MIN = float(os.environ.get("REFRESH_COOLDOWN_MIN", "30"))
RATE_LIMIT = int(os.environ.get("RATE_LIMIT_PER_MIN", "120"))
TRUST_PROXY = os.environ.get("TRUST_PROXY") == "1"
TOKEN = (os.environ.get("ADMIN_TOKEN") or os.environ.get("API_TOKEN") or "").strip()
MAX_BODY = 4096
FILES = {"xlsx": (report.XLSX_FILE, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
         "csv": (report.CSV_FILE, "text/csv; charset=utf-8")}


def log(msg):
    print(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {msg}", flush=True)


# ------------------------------------------------------------------ caching ----
class Cache:
    """Serialised JSON (+ gzip + ETag) rebuilt only when the store file changes."""

    def __init__(self):
        self.lock = threading.Lock()
        self.key = None
        self.items = {}

    def get(self, name, builder):
        try:
            st = os.stat(report.STORE)
            meta = os.stat(report.META) if os.path.exists(report.META) else None
            key = (st.st_mtime_ns, st.st_size, meta.st_mtime_ns if meta else 0)
        except OSError:
            key = (0, 0, 0)
        with self.lock:
            if key != self.key:
                self.key, self.items = key, {}
            if name not in self.items:
                raw = json.dumps(builder(report.load_store()), ensure_ascii=False,
                                 separators=(",", ":")).encode()
                self.items[name] = (raw, gzip.compress(raw, 6), '"' + hashlib.sha1(raw).hexdigest()[:20] + '"')
            return self.items[name]


CACHE = Cache()


class RateLimiter:
    def __init__(self, per_min):
        self.per_min, self.hits, self.lock = per_min, {}, threading.Lock()

    def allow(self, ip):
        now = time.time()
        with self.lock:
            q = self.hits.setdefault(ip, deque())
            while q and q[0] < now - 60:
                q.popleft()
            if len(q) >= self.per_min:
                return False
            q.append(now)
            if len(self.hits) > 5000:                      # forget idle clients
                for k in [k for k, v in self.hits.items() if not v or v[-1] < now - 60]:
                    self.hits.pop(k, None)
            return True


LIMITER = RateLimiter(RATE_LIMIT)


# ------------------------------------------------------------------- crawler ----
class Runner:
    """Runs the crawler as a separate process, one at a time, and keeps its output."""

    def __init__(self):
        self.lock = threading.Lock()
        self.proc = None
        self.log = deque(maxlen=400)
        self.started = self.finished = self.exit = None
        self.mode = ""

    def running(self):
        return self.proc is not None and self.finished is None

    def last_start(self):
        return self.started or 0

    def start(self, mode="new", sources=None):
        with self.lock:
            if self.running():
                return False
            args = [sys.executable, "-u", str(AGENT)]
            if mode == "all":
                args.append("--all")
            elif mode == "fresh":
                args.append("--forget")
                if os.path.exists(report.STORE):
                    shutil.copy(report.STORE, "jobs_store.backup.json")
            if sources:
                args.append("--sources=" + ",".join(sources))
            self.log.clear()
            self.started, self.finished, self.exit, self.mode = time.time(), None, None, mode
            self.proc = subprocess.Popen(args, cwd=DATA, env=dict(os.environ, PYTHONIOENCODING="utf-8"),
                                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                                         encoding="utf-8", errors="replace", bufsize=1)
            threading.Thread(target=self._pump, args=(self.proc,), daemon=True).start()
            if MAX_RUN_MINUTES > 0:
                t = threading.Timer(MAX_RUN_MINUTES * 60, self._timeout, args=(self.proc,))
                t.daemon = True
                t.start()
            log(f"crawl started: mode={mode} sources={sources or 'all'}")
            return True

    def _timeout(self, proc):
        if proc is self.proc and self.running():
            self.log.append(f"[!] stopped: ran longer than {MAX_RUN_MINUTES:g} minutes")
            log("crawl killed by watchdog")
            self._kill(proc)

    def _kill(self, proc):
        proc.terminate()
        t = threading.Timer(10, lambda: proc.poll() is None and proc.kill())
        t.daemon = True
        t.start()

    def _pump(self, proc):
        for line in proc.stdout:
            self.log.append(line.rstrip())
            print("[crawler] " + line.rstrip(), flush=True)      # visible in `docker compose logs api`
        proc.wait()
        self.exit, self.finished = proc.returncode, time.time()
        log(f"crawl finished: exit={self.exit}")

    def stop(self):
        if self.running():
            log("crawl stop requested")
            self._kill(self.proc)

    def wait(self, seconds):
        end = time.time() + seconds
        while self.running() and time.time() < end:
            time.sleep(0.2)

    def status(self):
        lines = list(self.log)
        progress = None
        for line in reversed(lines):
            m = re.search(r"analysing (\d+)/(\d+)", line)
            if m:
                progress = {"i": int(m.group(1)), "n": int(m.group(2))}
                break
        return {"running": self.running(), "mode": self.mode, "started": self.started,
                "finished": self.finished, "exit": self.exit, "progress": progress, "log": lines[-80:]}


RUNNER = Runner()


def cooldown_left():
    return max(0, COOLDOWN_MIN * 60 - (time.time() - RUNNER.last_start()))


def scheduler():
    """Automatic sync: once at start-up if the data is stale, then every REFRESH_HOURS."""
    time.sleep(5)
    while True:
        try:
            age = time.time() - os.path.getmtime(report.STORE) if os.path.exists(report.STORE) else 1e12
            if age > REFRESH_HOURS * 3600 and not RUNNER.running() and cooldown_left() == 0:
                RUNNER.start("new")
        except Exception as e:                                         # noqa: BLE001
            log(f"scheduler error: {e}")
        time.sleep(600)


# ---------------------------------------------------------------------- http ----
class Handler(BaseHTTPRequestHandler):
    server_version = "KTJApi"
    protocol_version = "HTTP/1.1"
    timeout = 30

    def log_message(self, fmt, *args):
        line = fmt % args
        if "/healthz" not in line and "timed out" not in line:       # idle keep-alive sockets closing are not errors
            log(f"{self.client_ip()} {line}")

    def client_ip(self):
        if TRUST_PROXY:
            for name in ("X-Real-IP", "True-Client-IP", "CF-Connecting-IP"):   # nginx / Render / Cloudflare
                real = (self.headers.get(name) or "").strip()
                if real:
                    return real
            fwd = (self.headers.get("X-Forwarded-For") or "").split(",")[-1].strip()   # set by Render/Fly/etc.
            if fwd:
                return fwd
        return self.client_address[0]

    def _origin(self):
        o = self.headers.get("Origin")
        if not o:
            return None
        return o if ("*" in CORS_ORIGINS or o in CORS_ORIGINS) else None

    def _authed(self):
        if len(TOKEN) < 16:
            return False
        got = self.headers.get("Authorization", "")
        got = got[7:] if got.lower().startswith("bearer ") else self.headers.get("X-API-Token", "")
        return hmac.compare_digest(got.strip().encode(), TOKEN.encode())

    def _send(self, code, body, ctype="application/json; charset=utf-8", extra=None):
        data = body if isinstance(body, bytes) else body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        origin = self._origin()
        if origin:
            self.send_header("Access-Control-Allow-Origin", "*" if "*" in CORS_ORIGINS else origin)
            self.send_header("Access-Control-Expose-Headers", "ETag, Content-Disposition")
            self.send_header("Vary", "Origin, Accept-Encoding")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def _json(self, code, obj, extra=None):
        extra = {"Cache-Control": "no-store", **(extra or {})}
        self._send(code, json.dumps(obj, ensure_ascii=False), extra=extra)

    def _cached(self, name, builder, max_age):
        raw, gz, etag = CACHE.get(name, builder)
        cc = f"public, max-age={max_age}" if max_age else "no-cache"      # no-cache = revalidate every time (304 is ~free)
        base = {"ETag": etag, "Cache-Control": cc, "Vary": "Accept-Encoding"}
        if self.headers.get("If-None-Match") == etag:
            return self._send(304, b"", extra=base)
        if "gzip" in self.headers.get("Accept-Encoding", ""):
            return self._send(200, gz, extra={**base, "Content-Encoding": "gzip"})
        self._send(200, raw, extra=base)

    def do_OPTIONS(self):
        origin = self._origin()
        if not origin:
            return self._send(403, b"")
        self._send(204, b"", extra={"Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                                    "Access-Control-Allow-Headers": "Authorization, Content-Type, If-None-Match",
                                    "Access-Control-Max-Age": "600"})

    do_HEAD = lambda self: self.do_GET()                                   # noqa: E731

    def do_GET(self):
        path = self.path.split("?")[0]
        if path in ("/healthz", "/"):                         # "/" = what Render's own probe requests
            return self._send(200, b"Kerala Tech Jobs API: ok\n", "text/plain")
        if not path.startswith("/api/"):
            return self._json(404, {"error": "not found"})
        if not LIMITER.allow(self.client_ip()):
            return self._json(429, {"error": "too many requests"}, {"Retry-After": "30"})
        if path == "/api/health":
            store = report.load_store()
            return self._json(200, {"ok": True, "jobs": len(store), "updated": report.store_updated(),
                                    "running": RUNNER.running(), "cooldown": int(cooldown_left()),
                                    "sources": report.load_meta()})
        if path == "/api/jobs":
            return self._cached("jobs", report.public_payload, 0)
        if path == "/api/companies":
            return self._cached("companies", lambda s: {"companies": report.companies(s)}, 600)
        # ---- admin
        if not self._authed():
            return self._json(401, {"error": "unauthorized"})
        if path == "/api/status":
            return self._json(200, RUNNER.status())
        m = re.fullmatch(r"/api/export/(xlsx|csv)", path)
        if m:
            name, ctype = FILES[m.group(1)]
            if not os.path.exists(name):
                return self._json(404, {"error": f"{name} has not been created yet"})
            with open(name, "rb") as f:
                return self._send(200, f.read(), ctype, {"Content-Disposition": f'attachment; filename="{name}"'})
        self._json(404, {"error": "not found"})

    def do_POST(self):
        path = self.path.split("?")[0]
        if not LIMITER.allow(self.client_ip()):
            self.close_connection = True                     # body not read: do not reuse the socket
            return self._json(429, {"error": "too many requests"}, {"Retry-After": "30"})
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            length = MAX_BODY + 1
        if length > MAX_BODY:
            self.close_connection = True
            return self._json(413, {"error": "request too large"})
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
            if not isinstance(body, dict):
                raise ValueError
        except ValueError:
            return self._json(400, {"error": "bad request"})
        if path == "/api/refresh":                  # public, but globally throttled
            if RUNNER.running():
                return self._json(202, {"ok": True, "running": True})
            wait = cooldown_left()
            if wait > 0:
                return self._json(429, {"error": "Jobs were refreshed recently.", "retry_after": int(wait)},
                                  {"Retry-After": str(int(wait))})
            RUNNER.start("new")
            return self._json(202, {"ok": True, "running": True})
        if not self._authed():
            return self._json(401, {"error": "unauthorized"})
        if path == "/api/run":
            mode = body.get("mode", "new")
            if mode not in ("new", "all", "fresh"):
                return self._json(400, {"error": "unknown mode"})
            srcs = [str(s).lower() for s in (body.get("sources") or []) if re.fullmatch(r"[A-Za-z]+", str(s))]
            if not RUNNER.start(mode, srcs):
                return self._json(409, {"error": "A crawl is already running."})
            return self._json(200, {"ok": True})
        if path == "/api/stop":
            RUNNER.stop()
            return self._json(200, {"ok": True})
        self._json(404, {"error": "not found"})


class Server(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 64


def main():
    if TOKEN and len(TOKEN) < 16:
        sys.exit("ADMIN_TOKEN must be at least 16 characters (or leave it unset to disable admin routes).")
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8765")))
    args = ap.parse_args()
    try:
        httpd = Server((args.host, args.port), Handler)
    except OSError as e:
        sys.exit(f"Could not start on {args.host}:{args.port}: {e}")

    def on_signal(signum, _frame):
        log(f"signal {signum}: shutting down")
        threading.Thread(target=httpd.shutdown, daemon=True).start()
    signal.signal(signal.SIGTERM, on_signal)
    signal.signal(signal.SIGINT, on_signal)

    log(f"Kerala Tech Jobs API on {args.host}:{args.port} (data: {DATA}); "
        f"auto-sync every {REFRESH_HOURS:g}h, admin {'on' if len(TOKEN) >= 16 else 'off'}")
    if REFRESH_HOURS > 0:
        threading.Thread(target=scheduler, daemon=True).start()
    try:
        httpd.serve_forever()
    finally:
        RUNNER.stop()
        RUNNER.wait(15)
        httpd.server_close()
        log("stopped")


if __name__ == "__main__":
    main()
