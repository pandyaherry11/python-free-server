#!/usr/bin/env python3
"""
Free Python Server - No dependencies (sirf Python stdlib)
Render / Railway / Fly.io / PythonAnywhere par free chalega.
URL free milega: https://your-name.onrender.com
"""
import os, json, html
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, quote, urljoin
import ssl, urllib.request, urllib.error, re

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

CTX = ssl._create_unverified_context()
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130 Safari/537.36'

def _proxied(base, uri):
    return '/proxy?url=' + quote(urljoin(base, uri.strip()), safe='')

def rewrite_playlist(text, base):
    out = []
    for line in text.splitlines():
        s = line.strip()
        if s.startswith('#EXT-X-KEY') or s.startswith('#EXT-X-MAP') or s.startswith('#EXT-X-MEDIA'):
            out.append(re.sub(r'URI="([^"]+)"', lambda m: 'URI="%s"' % _proxied(base, m.group(1)), line))
        elif s and not s.startswith('#'):
            out.append(_proxied(base, s))
        else:
            out.append(line)
    return ('\n'.join(out) + '\n').encode('utf-8')

def load_movies():
    """movies.json se movie list padho - nahi mili to khaali list."""
    try:
        with open(os.path.join(BASE_DIR, "movies.json"), encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, list) else []
    except Exception:
        return []

PORT = int(os.environ.get("PORT", "8000"))
HOST = "0.0.0.0"  # free hosts ke liye 0.0.0.0 zaroori hai

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):  # clean logs
        pass

    def send_json(self, data, code=200):
        body = json.dumps(data, ensure_ascii=False, indent=2).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_html(self, html, code=200):
        body = html.encode()
        self.send_response(code)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def handle_proxy(self, q):
        target = q.get('url', [''])[0]
        if not target.startswith('http'):
            self.send_json({"error": "bad url"}, 400); return
        headers = {'User-Agent': UA, 'Accept': '*/*'}
        if 'Range' in self.headers:
            headers['Range'] = self.headers['Range']
        req = urllib.request.Request(target, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=20, context=CTX) as r:
                final_url = r.url
                ctype = r.headers.get('Content-Type', '')
                is_playlist = ('mpegurl' in ctype or target.split('?')[0].endswith('.m3u8'))
                self.send_response(r.status)
                if 'Content-Range' in r.headers:
                    self.send_header('Content-Range', r.headers['Content-Range'])
                if 'Content-Length' in r.headers and not is_playlist:
                    self.send_header('Content-Length', r.headers['Content-Length'])
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Access-Control-Expose-Headers', 'Content-Length, Content-Range')
                if is_playlist:
                    body = r.read().decode('utf-8', 'ignore')
                    if body.lstrip().startswith('#EXTM3U'):
                        data = rewrite_playlist(body, final_url)
                    else:
                        data = body.encode('utf-8', 'ignore')
                    self.send_header('Content-Type', 'application/vnd.apple.mpegurl')
                    self.send_header('Content-Length', str(len(data)))
                    self.end_headers(); self.wfile.write(data); return
                self.send_header('Content-Type', ctype or 'video/MP2T')
                self.end_headers()
                while True:
                    chunk = r.read(65536)
                    if not chunk: break
                    self.wfile.write(chunk)
        except urllib.error.HTTPError as e:
            self.send_json({"error": "upstream %s" % e.code}, e.code or 502)
        except Exception as e:
            self.send_json({"error": "proxy error: %s" % e}, 502)

    def do_GET(self):
        p = urlparse(self.path)
        q = parse_qs(p.query)

        if p.path == "/":
            name = q.get("name", ["Dost"])[0]
            self.send_html(f"""<!doctype html><html lang="hi"><head><meta charset="utf-8">
<title>Free Python Server</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;text-align:center;padding:48px 20px}}
.card{{max-width:640px;margin:auto;background:#1e293b;padding:32px;border-radius:16px}}
code{{background:#0f172a;padding:2px 8px;border-radius:6px}}a{{color:#38bdf8}}</style></head>
<body><div class="card"><h1>✅ Python Server Online Hai!</h1>
<p>Hello <b>{name}</b>! Ye server bilkul FREE chal raha hai.</p>
<p>Time (UTC): <code>{datetime.now(timezone.utc).isoformat()}</code></p>
<p>Endpoints try karo:<br><br>
<a href="/movies">🎬 Movie Store</a> &nbsp; <a href="/excel">📊 Hari Excel</a> &nbsp; <a href="/tv?proxy=1">📺 TV Dekho Live</a> &nbsp; <a href="/api/health">/api/health</a> &nbsp; <a href="/api/time">/api/time</a> &nbsp;
<a href="/api/echo?msg=hello">/api/echo?msg=hello</a></p></div></body></html>""")
        elif p.path == "/excel":
            try:
                with open(os.path.join(BASE_DIR, "index.html"), encoding="utf-8") as f:
                    self.send_html(f.read())
            except FileNotFoundError:
                self.send_json({"error": "index.html nahi mili"}, 404)
        elif p.path == "/tv":
            try:
                with open(os.path.join(BASE_DIR, "tv.html"), encoding="utf-8") as f:
                    self.send_html(f.read())
            except FileNotFoundError:
                self.send_json({"error": "tv.html nahi mili"}, 404)
        elif p.path == "/proxy":
            self.handle_proxy(q)
        elif p.path == "/movies":
            movies = load_movies()
            term = q.get("q", [""])[0].lower()
            if term:
                movies = [m for m in movies if term in str(m.get("title", "")).lower()]
            cards = ""
            for m in movies:
                title = html.escape(str(m.get("title", "Untitled")))
                year = html.escape(str(m.get("year", "")))
                size = html.escape(str(m.get("size", "")))
                qual = html.escape(str(m.get("quality", "")))
                link = html.escape(str(m.get("link", "#")), quote=True)
                cards += f"""<div class="card"><div class="poster">🎬</div><h3>{title}</h3>
<p class="meta">{year} &nbsp;•&nbsp; {qual} &nbsp;•&nbsp; {size}</p>
<a class="btn" href="{link}" target="_blank" rel="noopener">▶ Watch / Download</a></div>"""
            if not cards:
                cards = '<p class="meta">Abhi koi movie nahi hai. movies.json me movie jodo — README dekho.</p>'
            self.send_html(f"""<!doctype html><html lang="hi"><head><meta charset="utf-8">
<title>🎬 Movie Store</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;margin:0;padding:24px 16px 48px}}
h1{{text-align:center}} .sub{{text-align:center;color:#94a3b8}}
form{{text-align:center;margin:20px 0}} input{{padding:12px 16px;border-radius:999px;border:1px solid #334155;background:#1e293b;color:#fff;width:min(420px,85vw);font-size:16px}}
button{{padding:12px 20px;border-radius:999px;border:none;background:#38bdf8;font-weight:800;cursor:pointer}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:16px;max-width:960px;margin:auto}}
.card{{background:#1e293b;border-radius:16px;padding:20px;text-align:center}}
.poster{{font-size:52px}} .meta{{color:#94a3b8;font-size:13px}}
.btn{{display:inline-block;background:#16a34a;color:#fff;text-decoration:none;font-weight:800;padding:10px 18px;border-radius:999px;margin-top:8px}}
a{{color:#38bdf8}}</style></head>
<body><h1>🎬 Movie Store</h1><p class="sub">{len(movies)} movie(s) mili &nbsp;•&nbsp; <a href="/">🏠 Home</a></p>
<form method="get" action="/movies"><input name="q" placeholder="Movie ka naam search karo…" value="{html.escape(term, quote=True)}"> <button>Search</button></form>
<div class="grid">{cards}</div></body></html>""")
        elif p.path == "/api/movies":
            movies = load_movies()
            term = q.get("q", [""])[0].lower()
            if term:
                movies = [m for m in movies if term in str(m.get("title", "")).lower()]
            self.send_json({"total": len(movies), "movies": movies})
        elif p.path == "/api/health":
            self.send_json({"status": "ok", "server": "python-free", "uptime_check": datetime.now(timezone.utc).isoformat()})
        elif p.path == "/api/time":
            self.send_json({"utc": datetime.now(timezone.utc).isoformat(), "unix": int(datetime.now().timestamp())})
        elif p.path == "/api/echo":
            msg = q.get("msg", [""])[0]
            self.send_json({"echo": msg, "length": len(msg)})
        else:
            self.send_json({"error": "404 - page nahi mila", "path": p.path, "hint": "try /, /api/health, /api/time"}, 404)

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0) or 0)
        raw = self.rfile.read(length).decode() if length else ""
        try:
            data = json.loads(raw) if raw else {}
        except Exception:
            data = {"raw": raw}
        if urlparse(self.path).path == "/api/echo":
            self.send_json({"received": data})
        else:
            self.send_json({"error": "404", "hint": "POST sirf /api/echo par hai"}, 404)

if __name__ == "__main__":
    print(f"🚀 Server chal raha hai: http://{HOST}:{PORT}")
    print("   Local test: http://localhost:%d/" % PORT)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
