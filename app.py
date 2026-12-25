#!/usr/bin/env python3
"""
Free Python Server - No dependencies (sirf Python stdlib)
Render / Railway / Fly.io / PythonAnywhere par free chalega.
URL free milega: https://your-name.onrender.com
"""
import os, json
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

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
<a href="/api/health">/api/health</a> &nbsp; <a href="/api/time">/api/time</a> &nbsp;
<a href="/api/echo?msg=hello">/api/echo?msg=hello</a></p></div></body></html>""")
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
