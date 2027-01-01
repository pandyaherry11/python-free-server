#!/usr/bin/env python3
"""
Free Python Server - No dependencies (sirf Python stdlib)
Render / Railway / Fly.io / PythonAnywhere par free chalega.
URL free milega: https://your-name.onrender.com
"""
import os, json, io, asyncio, time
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

def load_voices():
    try:
        with open(VOICES_FILE, encoding="utf-8") as handle:
            voices = json.load(handle)
        return voices if isinstance(voices, list) else []
    except Exception:
        return []


# ---------- Live TV (official YouTube live streams) ----------
LIVE_CHANNELS = {
    "ddnews": {"name": "DD News", "handle": "DDNews", "category": "News"},
    "ddindia": {"name": "DD India", "handle": "DDIndia", "category": "News"},
    "sansadtv": {"name": "Sansad TV", "handle": "sansadtv", "category": "Parliament"},
    "ddkisan": {"name": "DD Kisan", "handle": "DDKisan", "category": "Kisan"},
    "aajtak": {"name": "Aaj Tak", "handle": "AajTak", "category": "Hindi News"},
    "abpnews": {"name": "ABP News", "handle": "ABPNews", "category": "Hindi News"},
    "republicbharat": {"name": "Republic Bharat", "handle": "RepublicBharat", "category": "Hindi News"},
    "zeenews": {"name": "Zee News", "handle": "ZeeNews", "category": "Hindi News"},
    "news18india": {"name": "News18 India", "handle": "News18India", "category": "Hindi News"},
    "indiatv": {"name": "India TV", "handle": "IndiaTV", "category": "Hindi News"},
    "ndtvindia": {"name": "NDTV India", "handle": "NDTVIndia", "category": "Hindi News"},
    "tv9bharatvarsh": {"name": "TV9 Bharatvarsh", "handle": "TV9Bharatvarsh", "category": "Hindi News"},
    "ndtv": {"name": "NDTV 24x7", "handle": "NDTV", "category": "English News"},
    "indiatoday": {"name": "India Today", "handle": "indiatoday", "category": "News"},
    "wion": {"name": "WION", "handle": "WION", "category": "World News"},
    "zeebusiness": {"name": "Zee Business", "handle": "ZeeBusiness", "category": "Business"},
    "etnow": {"name": "ET Now", "handle": "ETNow", "category": "Business"},
    "moneycontrol": {"name": "Moneycontrol", "handle": "moneycontrol", "category": "Business"},
    "timesnow": {"name": "Times Now", "handle": "TimesNow", "category": "English News"},
    "mirrornow": {"name": "Mirror Now", "handle": "MirrorNow", "category": "English News"},
    "firstpost": {"name": "Firstpost", "handle": "Firstpost", "category": "News"},
    "ddbharati": {"name": "DD Bharati", "handle": "DDBharati", "category": "Culture"},
    "zee24taas": {"name": "Zee 24 Taas", "handle": "Zee24Taas", "category": "Marathi News"},
    "tv9kannada": {"name": "TV9 Kannada", "handle": "TV9Kannada", "category": "Kannada News"},
    "news18tamilnadu": {"name": "News18 Tamil Nadu", "handle": "News18TamilNadu", "category": "Tamil News"},
    "news18kannada": {"name": "News18 Kannada", "handle": "News18Kannada", "category": "Kannada News"},
    # Movies (official YouTube channels — live movie streams)
    "dishoomfilms": {"name": "Dishoom Films", "handle": "DishoomFilms", "category": "Movies"},
    "angeldigital": {"name": "Angel Digital Bangla Movies", "handle": "BengaliMoviesAngelDigital", "category": "Movies"},
    "icinemashows": {"name": "iCinema Bangla Movies", "handle": "iCinemashows", "category": "Movies"},
    "airbudtv": {"name": "Air Bud TV Movies", "handle": "airbudtv", "category": "Movies"},
    "cctv6english": {"name": "China Movie Channel", "handle": "CCTV6-English", "category": "Movies"},
    "disneychannel": {"name": "Disney Channel Movie", "handle": "disneychannel", "category": "Movies"},
    "barbie": {"name": "Barbie Movie", "handle": "Barbie", "category": "Movies"},
    "mylittlepony": {"name": "My Little Pony Movies", "handle": "MyLittlePonyOfficial", "category": "Movies"},
    "benandholly": {"name": "Ben & Holly Movie", "handle": "BenAndHollysLittleKingdom", "category": "Movies"},
    "ben10": {"name": "Ben 10 Movie", "handle": "Ben10", "category": "Movies"},
}

LIVE_HEADERS = {
    "User-Agent": UA,
    "Accept-Language": "en-US,en;q=0.9",
    "Cookie": "CONSENT=YES+cb",
}
LIVE_CACHE_SECONDS = 60
_live_cache = {}
_live_canonical = re.compile(
    r'<link rel="canonical" href="https://www\.youtube\.com/watch\?v=([A-Za-z0-9_-]{11})"'
)


def live_url(key):
    return "https://www.youtube.com/@" + LIVE_CHANNELS[key]["handle"] + "/live"


_live_debug = {}


def resolve_live(handle, debug=False):
    """Return current live videoId for the channel handle, or None."""
    now = time.time()
    hit = _live_cache.get(handle)
    if hit and now - hit[0] < LIVE_CACHE_SECONDS and not debug:
        return hit[1]

    video_id = None
    info = {}
    try:
        req = urllib.request.Request("https://www.youtube.com/@" + handle + "/live", headers=LIVE_HEADERS)
        with urllib.request.urlopen(req, timeout=8, context=CTX) as resp:
            page = resp.read().decode("utf-8", "ignore")
            info["status"] = resp.status
            info["final_url"] = resp.url
        match = _live_canonical.search(page)
        info["len"] = len(page)
        info["canonical"] = match.group(1) if match else None
        info["isLiveNow"] = '"isLiveNow":true' in page
        info["title"] = (re.search(r"<title>(.*?)</title>", page, re.S).group(1)[:160] if re.search(r"<title>(.*?)</title>", page, re.S) else None)
        info["consent"] = "consent" in page.lower()[:5000]
        info["og_title"] = (re.search(r'<meta property="og:title" content="([^"]*)"', page).group(1)[:160] if re.search(r'<meta property="og:title" content="([^"]*)"', page) else None)
        info["og_video"] = (re.search(r'<meta property="og:video:url" content="([^"]*)"', page).group(1)[:200] if re.search(r'<meta property="og:video:url" content="([^"]*)"', page) else None)
        pidx = page.find('"playabilityStatus"')
        info["playability"] = page[pidx:pidx+360] if pidx >= 0 else None
        vidx = page.find('"videoDetails"')
        info["videoDetails"] = page[vidx:vidx+260] if vidx >= 0 else None
        low = page.lower()
        info["markers"] = {k: (k in low) for k in ["not a bot", "not available in your country", "before you continue", "unavailable", "sign in to confirm", "livebroadcastdetails", "islivenow", "watch?v=", "this live event will begin", "live stream"]}
        info["counts"] = {"videoId": page.count('"videoId":"'), "isLiveNowTrue": page.count('"isLiveNow":true'), "isLiveTrue": page.count('"isLive":true')}
        if match and '"isLiveNow":true' in page:
            video_id = match.group(1)
    except Exception as exc:
        info["error"] = repr(exc)

    _live_debug[handle] = info
    if not debug:
        _live_cache[handle] = (now, video_id)
    return video_id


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
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_page(self, filename):
        try:
            with open(os.path.join(BASE_DIR, filename), encoding="utf-8") as f:
                self.send_html(f.read())
        except FileNotFoundError:
            self.send_json({"error": filename + " nahi mili"}, 404)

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

        if p.path in ("/", "/portfolio"):
            self.send_page("index.html")
        elif p.path == "/excel":
            self.send_page("excel.html")
        elif p.path == "/tv":
            self.send_page("tv.html")
        elif p.path == "/proxy":
            self.handle_proxy(q)
        elif p.path == "/api/live/channels":
            self.send_json({
                "channels": [
                    {"key": key, "name": ch["name"], "category": ch["category"], "url": live_url(key)}
                    for key, ch in LIVE_CHANNELS.items()
                ]
            })
        elif p.path.startswith("/api/live/"):
            key = p.path[len("/api/live/"):].strip("/")
            ch = LIVE_CHANNELS.get(key)
            if not ch:
                self.send_json({"ok": False, "error": "unknown channel"}, 404)
                return
            dbg = q.get("debug", ["0"])[0] == "1"
            video_id = resolve_live(ch["handle"], debug=dbg)
            if not video_id:
                self.send_json({
                    "ok": False,
                    "key": key,
                    "name": ch["name"],
                    "url": live_url(key),
                    "error": "Channel abhi live nahi hai",
                    **({"debug": _live_debug.get(ch["handle"])} if dbg else {}),
                })
                return
            self.send_json({
                "ok": True,
                "key": key,
                "name": ch["name"],
                "videoId": video_id,
                "embed": "https://www.youtube.com/embed/" + video_id + "?autoplay=1&rel=0",
                "url": live_url(key),
                **({"debug": _live_debug.get(ch["handle"])} if dbg else {}),
            })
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
