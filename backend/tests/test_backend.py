"""Offline tests: fake Infopark/Technopark/Workday sites + the real crawler, store and API.

Run:  cd backend && python3 -m unittest discover -s tests -v
"""
import gzip, json, os, subprocess, sys, tempfile, threading, time, unittest, urllib.error, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

TODAY = time.strftime("%d-%m-%Y")
FUTURE = "01-01-2099"
PAST = "01-01-2020"


def rows(items):
    tr = "".join(f"<tr><td>{d}</td><td>{t}</td><td>{c}</td><td>{cl}</td>"
                 f"<td><a href='/company-jobs/details/{i}'>Details</a></td></tr>" for i, t, c, d, cl in items)
    return f"<html><body><table>{tr}</table><footer>jobs@infopark.in</footer></body></html>"


INFO = {1: [(1, "DevOps Engineer", "Acme Labs", TODAY, FUTURE), (2, "HR Executive", "Beta Soft", TODAY, FUTURE)],
        2: [(3, "QA Tester", "Acme Labs", TODAY, PAST)]}


def cards(items):
    out = "".join(f"<div class='card'><h3>{t}</h3><p>{c}</p><span>{d}</span><span>{cl}</span>"
                  f"<a href='/job-details/{i}'>View</a></div>" for i, t, c, d, cl in items)
    return f"<html><body>{out}</body></html>"


TECH = [(11, "Site Reliability Engineer", "Zeta Tech", "05 Dec 2026", "05 Jan 2099"),
        (12, "Digital Marketing Executive", "Zeta Tech", "04 Dec 2026", "05 Jan 2099")]


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, body, ctype="text/html"):
        b = body.encode()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        path, _, q = self.path.partition("?")
        if path == "/companies-job":
            page = int(dict(x.split("=") for x in q.split("&") if "=" in x).get("page", "1"))
            return self._send(rows(INFO.get(page, INFO[2])))     # site that ignores out-of-range pages
        if path.startswith("/company-jobs/details/"):
            return self._send("<html><body><h1>Job</h1><p>Job Description We need 3-5 years of AWS. "
                              "Send CV to careers@acme-labs.com or call 9847012345.</p>"
                              "<footer>jobs@infopark.in</footer></body></html>")
        if path == "/job-search":
            return self._send(cards(TECH))
        if path.startswith("/job-details/"):
            return self._send("<html><body><p>Job Description 2+ years. hr@zeta.io</p></body></html>")
        self.send_response(404)
        self.end_headers()

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(n))
        off = body["offset"]
        posts = [{"title": f"Software Engineer {i}", "externalPath": f"/job/Tokyo/Eng_{i}",
                  "locationsText": "Tokyo, Japan", "postedOn": "Posted 3 Days Ago"} for i in range(off, min(off + 20, 45))]
        self._send(json.dumps({"total": 45 if off == 0 else 0, "jobPostings": posts}), "application/json")


def serve(handler):
    srv = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


class CategoryTests(unittest.TestCase):
    def test_titles(self):
        from categories import categorize
        cases = {"Senior DevOps Engineer": "devops", "Site Reliability Engineer": "sre", "QA Automation Tester": "qa",
                 "Business Analyst": "ba", "Digital Marketing Executive": "marketing", "Data Engineer": "data",
                 "Machine Learning Engineer": "aiml", "SOC Analyst": "security", "Product Manager": "product",
                 "Technical Support Engineer": "support", "Project Manager": "management", "HR Executive": "finance-hr",
                 "Full Stack Developer": "fullstack", "Java Developer": "engineering"}
        for title, cat in cases.items():
            self.assertIn(cat, categorize(title), title)
        self.assertEqual(categorize("Receptionist"), [])
        self.assertNotIn("qa", categorize("Quality of Life Specialist"))


class CrawlerAndApi(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fake = serve(Fake)
        base = f"http://127.0.0.1:{cls.fake.server_address[1]}"
        cls.tmp = tempfile.TemporaryDirectory()
        os.chdir(cls.tmp.name)
        import job_agent
        cls.agent = job_agent
        job_agent.SOURCES[:] = [
            {"name": "Infopark", "kind": "rows", "render": False, "details": True,
             "url": base + "/companies-job?search=&page={n}", "hint": "/company-jobs/details/", "location": "Kochi, Kerala"},
            {"name": "Technopark", "kind": "cards", "render": False, "details": True,
             "url": base + "/job-search?search=&type=&page={n}", "hint": "job-detail", "location": "Thiruvananthapuram, Kerala"},
            {"name": "Rakuten", "kind": "workday", "render": False, "details": False, "host": f"127.0.0.1:{cls.fake.server_address[1]}",
             "tenant": "t", "site": "s", "company": "Rakuten", "location": "Global"}]
        job_agent.MAX_PAGES = 5
        job_agent.time.sleep = lambda *_: None
        # Workday is https in production; the fake speaks http
        orig = job_agent.crawl_workday

        def wd(src):
            import requests
            real_post = requests.post
            requests.post = lambda url, **kw: real_post(url.replace("https://", "http://"), **kw)
            try:
                return orig(src)
            finally:
                requests.post = real_post
        job_agent.crawl_workday = wd
        sys.argv = ["job_agent.py"]
        job_agent.main()

    def test_store_contents(self):
        import report
        store = report.load_store()
        by = {}
        for j in store.values():
            by.setdefault(j["source"], []).append(j)
        self.assertEqual(len(by["Infopark"]), 3)            # pagination stopped when nothing new came back
        self.assertEqual(len(by["Technopark"]), 2)
        self.assertEqual(len(by["Rakuten"]), 45)            # Workday paging with total only on page 1
        dev = next(j for j in by["Infopark"] if j["title"] == "DevOps Engineer")
        self.assertEqual(dev["emails"], ["careers@acme-labs.com"])   # portal footer mail ignored
        self.assertEqual(dev["phones"], ["+91 9847012345"])
        self.assertEqual(dev["exp"], "3-5 yrs")
        tech = next(j for j in by["Technopark"] if "Reliability" in j["title"])
        self.assertEqual(tech["company"], "Zeta Tech")
        self.assertEqual(tech["emails"], ["hr@zeta.io"])
        self.assertEqual(by["Rakuten"][0]["location"], "Tokyo, Japan")
        meta = report.load_meta()
        self.assertTrue(all(meta[s]["ok"] for s in ("Infopark", "Technopark", "Rakuten")))
        self.assertEqual(meta["Rakuten"]["status_code"], 200)

    def test_payload_hides_closed_and_tags(self):
        import report
        p = report.public_payload(report.load_store())
        titles = [j["title"] for j in p["jobs"]]
        self.assertNotIn("QA Tester", titles)                # closing date 2020 -> hidden
        job = next(j for j in p["jobs"] if j["title"] == "Site Reliability Engineer")
        self.assertEqual(job["cats"], ["sre"])
        self.assertNotIn("desc", job)
        comps = report.companies(report.load_store())
        self.assertEqual({c["name"] for c in comps}, {"Acme Labs", "Beta Soft", "Zeta Tech"})

    def test_second_run_is_incremental(self):
        import report
        before = report.load_store()
        first_seen = {k: v["first_seen"] for k, v in before.items()}
        self.agent.main()
        after = report.load_store()
        self.assertEqual(len(after), len(before))
        self.assertEqual(first_seen, {k: v["first_seen"] for k, v in after.items()})

    def test_dead_source_does_not_wipe_jobs(self):
        import report
        keep = self.agent.SOURCES[0]["url"]
        self.agent.SOURCES[0]["url"] = "http://127.0.0.1:1/x?page={n}"       # connection refused
        try:
            self.agent.main()
        finally:
            self.agent.SOURCES[0]["url"] = keep
        store = report.load_store()
        self.assertTrue(all(j["active"] for j in store.values() if j["source"] == "Infopark"))
        self.assertFalse(report.load_meta()["Infopark"]["ok"])
        self.assertFalse(any(j["source"] == "Infopark" for j in report.public_payload(store)["jobs"]))
        self.assertNotIn("Acme Labs", {c["name"] for c in report.companies(store)})
        self.agent.main()                                                    # recovers
        store = report.load_store()
        self.assertTrue(any(j["source"] == "Infopark" for j in report.public_payload(store)["jobs"]))
        self.assertIn("Acme Labs", {c["name"] for c in report.companies(store)})

    def test_rakuten_only_visible_after_http_200(self):
        import report
        original_meta = report.load_meta()
        try:
            meta = dict(original_meta)
            meta["Rakuten"] = dict(meta["Rakuten"], ok=False, status_code=429)
            report.save_meta(meta)
            self.assertFalse(any(j["source"] == "Rakuten" for j in report.public_payload(report.load_store())["jobs"]))

            meta["Rakuten"]["status_code"] = 200
            report.save_meta(meta)
            self.assertTrue(any(j["source"] == "Rakuten" for j in report.public_payload(report.load_store())["jobs"]))
        finally:
            report.save_meta(original_meta)

    def test_rakuten_http_error_status_is_recorded(self):
        import requests
        original_post, original_argv = requests.post, sys.argv

        def too_many_requests(*args, **kwargs):
            response = requests.Response()
            response.status_code = 429
            response.url = args[0]
            response._content = b""
            return response

        requests.post = too_many_requests
        sys.argv = ["job_agent.py", "--sources", "rakuten"]
        try:
            self.agent.main()
        finally:
            requests.post, sys.argv = original_post, original_argv

        import report
        self.assertEqual(report.load_meta()["Rakuten"]["status_code"], 429)
        self.assertFalse(any(j["source"] == "Rakuten" for j in report.public_payload(report.load_store())["jobs"]))
        self.agent.main()
        self.assertTrue(any(j["source"] == "Rakuten" for j in report.public_payload(report.load_store())["jobs"]))


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        import report
        os.chdir(cls.tmp.name)
        store = {f"https://x/{i}": {"url": f"https://x/{i}", "title": "DevOps Engineer", "company": "Acme",
                                    "source": "Infopark", "emails": ["hr@acme.io"], "closes": FUTURE,
                                    "first_seen": "2026-12-01T00:00:00", "active": True} for i in range(3)}
        report.save_store(store)
        report.save_meta({"Infopark": {"count": 3, "ok": True, "error": "", "at": "now"}})
        env = dict(os.environ, DATA_DIR=cls.tmp.name, PORT="18765", HOST="127.0.0.1", ADMIN_TOKEN="x" * 20,
                   REFRESH_HOURS="0", RATE_LIMIT_PER_MIN="40", REFRESH_COOLDOWN_MIN="30")
        cls.proc = subprocess.Popen([sys.executable, str(ROOT / "server.py")], env=env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(50):
            try:
                urllib.request.urlopen("http://127.0.0.1:18765/healthz", timeout=1)
                break
            except Exception:
                time.sleep(0.1)

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        cls.proc.wait(10)

    def req(self, path, method="GET", headers=None, body=None):
        r = urllib.request.Request("http://127.0.0.1:18765" + path, method=method, headers=headers or {},
                                   data=json.dumps(body).encode() if body is not None else None)
        try:
            with urllib.request.urlopen(r, timeout=10) as resp:
                return resp.status, dict(resp.headers), resp.read()
        except urllib.error.HTTPError as e:
            return e.code, dict(e.headers), e.read()

    def test_jobs_public_cached_gzip(self):
        s, h, b = self.req("/api/jobs", headers={"Accept-Encoding": "gzip"})
        self.assertEqual(s, 200)
        self.assertEqual(h["Content-Encoding"], "gzip")
        self.assertEqual(h["Cache-Control"], "no-cache")      # a finished crawl must show up immediately
        data = json.loads(gzip.decompress(b))
        self.assertEqual(data["count"], 3)
        self.assertEqual(data["jobs"][0]["cats"], ["devops"])
        s2, _, _ = self.req("/api/jobs", headers={"If-None-Match": h["ETag"]})
        self.assertEqual(s2, 304)

    def test_companies_and_health(self):
        s, _, b = self.req("/api/companies")
        self.assertEqual(json.loads(b)["companies"][0]["emails"], ["hr@acme.io"])
        s, _, b = self.req("/api/health")
        self.assertTrue(json.loads(b)["sources"]["Infopark"]["ok"])

    def test_admin_requires_token(self):
        self.assertEqual(self.req("/api/status")[0], 401)
        self.assertEqual(self.req("/api/run", "POST", body={"mode": "new"})[0], 401)
        self.assertEqual(self.req("/api/status", headers={"Authorization": "Bearer " + "x" * 20})[0], 200)
        self.assertEqual(self.req("/api/status", headers={"Authorization": "Bearer wrong"})[0], 401)

    def test_zz_rate_limit_and_bad_input(self):
        codes = [self.req("/api/health")[0] for _ in range(60)]
        self.assertIn(429, codes)
        self.assertEqual(self.req("/nope")[0], 404)


if __name__ == "__main__":
    unittest.main()


class PaginationDiscovery(unittest.TestCase):
    """Site whose pager uses ?p=N links (not ?page=N): the crawler must follow the links it is shown."""

    def test_follows_site_links_and_load_more(self):
        import job_agent
        pages = {1: [(1, "Cloud Engineer", "A", TODAY, FUTURE)], 2: [(2, "QA Tester", "B", TODAY, FUTURE)],
                 3: [(3, "HR Executive", "C", TODAY, FUTURE)]}

        class H(Fake):
            def do_GET(self):
                path, _, q = self.path.partition("?")
                if path == "/list":
                    n = int(dict(x.split("=") for x in q.split("&") if "=" in x).get("p", "1"))
                    nxt = f"<a href='/list?p={n + 1}'>next</a>" if n < 3 else ""
                    return self._send(rows(pages[n]).replace("</table>", "</table>" + nxt))
                super().do_GET()

        srv = serve(H)
        src = {"name": "X", "kind": "rows", "render": False, "details": False, "hint": "/company-jobs/details/",
               "url": f"http://127.0.0.1:{srv.server_address[1]}/list?page={{n}}"}   # numbered guess is wrong on purpose
        old = job_agent.time.sleep
        job_agent.time.sleep = lambda *_: None
        try:
            self.assertEqual(len(job_agent.crawl_html(src)), 3)
        finally:
            job_agent.time.sleep = old
            srv.shutdown()
