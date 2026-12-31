#!/usr/bin/env python3
"""
Free Python Server - No dependencies (sirf Python stdlib)
Render / Railway / Fly.io / PythonAnywhere par free chalega.
URL free milega: https://your-name.onrender.com
"""
import os, json, html, io, asyncio
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, quote, urljoin
import ssl, urllib.request, urllib.error, re

try:
    import edge_tts
    EDGE_TTS_AVAILABLE = True
except Exception:
    edge_tts = None
    EDGE_TTS_AVAILABLE = False

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
VOICE_DIR = os.path.join(BASE_DIR, "voice")
STATIC_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
}
VOICES_FILE = os.path.join(VOICE_DIR, "voices.json")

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


def load_voices():
    try:
        with open(VOICES_FILE, encoding="utf-8") as handle:
            voices = json.load(handle)
        return voices if isinstance(voices, list) else []
    except Exception:
        return []


async def synthesize_audio(text, voice, rate, pitch):
    buffer = io.BytesIO()
    communicate = edge_tts.Communicate(text, voice, rate=rate, volume="+0%", pitch=pitch)
    async for chunk in communicate.stream():
        if chunk.get("type") == "audio":
            buffer.write(chunk["data"])
    return buffer.getvalue()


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

    def send_audio(self, data):
        self.send_response(200)
        self.send_header("Content-Type", "audio/mpeg")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def send_file(self, relative_path):
        full_path = os.path.realpath(os.path.join(VOICE_DIR, relative_path.lstrip("/")))
        if os.path.commonpath([VOICE_DIR, full_path]) != VOICE_DIR or not os.path.isfile(full_path):
            self.send_json({"error": "not found"}, 404)
            return
        with open(full_path, "rb") as handle:
            data = handle.read()
        self.send_response(200)
        self.send_header("Content-Type", STATIC_TYPES.get(os.path.splitext(full_path)[1].lower(), "application/octet-stream"))
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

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

    def handle_tts(self, params):
        text = str(params.get("text", ""))
        voice = str(params.get("voice", ""))
        rate = str(params.get("rate", "+0%"))
        pitch = str(params.get("pitch", "+0Hz"))
        if not text.strip() or not voice:
            self.send_json({"error": "Text and voice are required."}, 400)
            return
        if len(text) > 5000:
            self.send_json({"error": "Text is too long. Please use less than 5000 characters."}, 413)
            return
        if not EDGE_TTS_AVAILABLE:
            self.send_json({"error": "edge-tts is unavailable."}, 502)
            return
        try:
            audio = asyncio.run(synthesize_audio(text, voice, rate, pitch))
            self.send_audio(audio)
        except Exception as exc:
            self.send_json({"error": f"Voice service error: {exc}"}, 502)

    def do_GET(self):
        p = urlparse(self.path)
        q = parse_qs(p.query)

        if p.path == "/":
            name = q.get("name", ["Dost"])[0]
            self.send_html(f"""<!doctype html><html lang="hi"><head><meta charset="utf-8">
<title>Free Python Server — Sab Apps Ek Jagah</title><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;text-align:center;padding:32px 16px 48px;margin:0}}
.wrap{{max-width:900px;margin:auto}}
.grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin:24px 0}}
.app{{background:#1e293b;border-radius:18px;padding:24px 18px;text-align:center}}
.num{{display:inline-grid;place-items:center;width:38px;height:38px;border-radius:50%;background:#38bdf8;color:#0f172a;font-weight:900;font-size:19px;margin-bottom:10px}}
.app h2{{margin:6px 0 8px;font-size:21px}}
.app p{{color:#94a3b8;font-size:14px;min-height:38px}}
.btn{{display:inline-block;margin-top:10px;background:#38bdf8;color:#0f172a;font-weight:800;text-decoration:none;border-radius:12px;padding:12px 22px}}
.small{{font-size:13px;color:#94a3b8}} .small a{{color:#38bdf8}}
code{{background:#0f172a;padding:2px 8px;border-radius:6px}}
</style></head>
<body><div class="wrap"><h1>✅ Python Server Online Hai!</h1>
<p>Hello <b>{name}</b>! Sab apps ek hi jagah — number chuno aur kholo:</p>
<div class="grid">
<div class="app"><span class="num">1</span><h2>📺 TV Dekho Live</h2><p>2100+ live channels — Sports, Movies, TV Shows, News, Music, Kids sab categories</p><a class="btn" href="/tv?proxy=1">▶ TV Chalao</a></div>
<div class="app"><span class="num">2</span><h2>📊 Hari Excel</h2><p>Online Excel sheet — banao, save karo, kahin se bhi kholo</p><a class="btn" href="/excel">📊 Excel Kholo</a></div>
<div class="app"><span class="num">3</span><h2>🎬 Movie Store</h2><p>Apni movies ki list — naam search karke dekho/download karo</p><a class="btn" href="/movies">🎬 Movies Dekho</a></div>
<div class="app"><span class="num">4</span><h2>VoiceKit</h2><p>Type text, neural voice se sunco, record karo, aur MP3 download karo.</p><a class="btn" href="/voice/">VoiceKit Kholo</a></div>
</div>
<p class="small">Server time (UTC): <code>{datetime.now(timezone.utc).isoformat()}</code><br><br>
Chhote links: <a href="/api/health">/api/health</a> · <a href="/api/time">/api/time</a> · <a href="/api/echo?msg=hello">/api/echo</a></p>
</div></body></html>""")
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
        elif p.path == "/api/voices":
            if not EDGE_TTS_AVAILABLE:
                self.send_json({"error": "edge-tts is unavailable."}, 502)
                return
            voices = load_voices()
            if not voices:
                self.send_json({"error": "Voice list unavailable."}, 502)
                return
            self.send_json(voices)
            return
        elif p.path == "/api/tts":
            self.handle_tts({key: values[0] if isinstance(values, list) and values else values for key, values in q.items()})
            return
        elif p.path == "/voice":
            self.send_response(302)
            self.send_header("Location", "/voice/")
            self.end_headers()
        elif p.path == "/voice/":
            self.send_file("index.html")
        elif p.path.startswith("/voice/"):
            self.send_file(p.path[len("/voice/"):])
        else:
            self.send_json({"error": "404 - page nahi mila", "path": p.path, "hint": "try /, /api/health, /api/time"}, 404)

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0) or 0)
        raw = self.rfile.read(length).decode() if length else ""
        try:
            data = json.loads(raw) if raw else {}
        except Exception:
            self.send_json({"error": "Invalid request body."}, 400)
            return
        path = urlparse(self.path).path
        if path == "/api/tts":
            self.handle_tts(data)
            return
        if path == "/api/echo":
            self.send_json({"received": data})
        else:
            self.send_json({"error": "404", "hint": "POST /api/echo aur /api/tts support hain"}, 404)

if __name__ == "__main__":
    print(f"🚀 Server chal raha hai: http://{HOST}:{PORT}")
    print("   Local test: http://localhost:%d/" % PORT)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
