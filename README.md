# 🐍 Python Free Server + Free Domain

Ye server **100% free** hai. VoiceKit ke liye `edge-tts` chahiye; baaki apps sirf Python stdlib use karte hain.
Deploy karte hi tumhe free domain milega, jaise: `https://python-free-server.onrender.com`

## Local chalana (apne computer par)

```bash
cd python-free-server
python3 app.py
```

Phir browser kholo: http://localhost:8000

## 🌐 Method 1 (Best): Render — Free Domain `*.onrender.com`

1. https://render.com par free account banao (GitHub se login sabse easy)
2. **New + → Web Service**
3. Apna GitHub repo select karo (pehle is folder ko GitHub par push karo — neeche dekho)
4. Settings:
   - **Runtime:** Python
   - **Build Command:** khaali chhodo, ya `pip install -r requirements.txt`
   - **Start Command:** `python app.py`
   - **Instance Type:** Free
5. **Create Web Service** dabao — 2-3 minute me URL milega:
   `https://python-free-server.onrender.com` ✅ (ye hi tumhari free domain hai)

> Note: Free Render server 15 min idle ho to so jata hai, pehli request par ~30 sec lag sakta hai. Paise nahi lagte.

## ⚡ Method 2: Turant domain chahiye? Cloudflare Tunnel (bina deploy kiye)

Apne computer par server chalao (`python3 app.py`), phir dusre terminal me:

```bash
# cloudflared install karo: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/
cloudflared tunnel --url http://localhost:8000
```

Output me milega: `https://something-random.trycloudflare.com` — **turant live free domain**, jab tak tumhara PC on hai.

## Aur free options

| Host | Free Domain | Note |
|---|---|---|
| Render | `*.onrender.com` | Upar Method 1 (recommended) |
| PythonAnywhere | `*.pythonanywhere.com` | Web tab me `app.py` ka WSGI path set karna hota hai |
| Railway | `*.upNow.app` | $5 free credit/mahina |
| Fly.io | `*.fly.dev` | Free quota ke baad card mang sakta hai |

## GitHub par push karna (Render ke liye)

```bash
cd python-free-server
git init && git add . && git commit -m "free python server"
git branch -M main
git remote add origin https://github.com/TUMHARA_USERNAME/python-free-server.git
git push -u origin main
```

## Endpoints

| URL | Kaam |
|---|---|
| `/` | Homepage |
| `/api/health` | Server zinda hai? check |
| `/api/time` | Abhi ka time (UTC) |
| `/api/echo?msg=hello` | Jo bhejo, wahi wapas |
| `POST /api/echo` | JSON bhejo, wapas milega |
| `/voice` | VoiceKit — type/hear/record aur MP3 download |
| `/api/voices` | Neural voice list |
| `/api/tts` | Neural audio (POST JSON: text, voice, rate, pitch) |
| `/movies` | 🎬 Movie Store page (search ke sath) |
| `/api/movies` | Movie list JSON me — `?q=name` se search |

## 🎬 Movie Store — movie kahan rakhein?

Movie file (1-2 GB) GitHub (100 MB limit) aur Render (restart par delete) par **nahi** rakhi ja sakti.
Isliye file alag free store par rakho, aur uska link `movies.json` me jodo:

1. **Telegram (best, unlimited free):** App kholo → Private Channel banao ya Saved Messages → 📎 attach → movie file bhejo (max 2 GB/file; badi movie ko 720p compress karo ya 2 hisso me bhejo) → file par **Share/Forward** karke link rakho.
   Ya **Google Drive (15 GB free):** drive.google.com → New → File upload → file par right-click → Share → "Anyone with the link".
2. `movies.json` me ek entry jodo:
   ```json
   {"title": "Movie Ka Naam", "year": "2026", "size": "1.4 GB", "quality": "720p", "link": "TUMHARA_LINK_YAHAN"}
   ```
3. Push karo — Render khud update hoga, `/movies` page par movie dikhegi.
   PC band ho to bhi domain chalegi, kyunki file Telegram/Drive cloud par hai.

## VoiceKit

`/voice` par VoiceKit chalega: type/hear, mic/STT, recording, aur neural MP3 download. Uske liye `voice/` folder aur `edge-tts` package zaroori hai; TV/Excel/Movies ke liye nahi. Server `/api/voices` ke liye bundled voice list aur `/api/tts` ke liye edge-tts use karta hai; TV/Excel/Movies ke liye sirf stdlib chahiye.

## Apna code add karna

`app.py` me `Handler.do_GET` me naya `elif p.path == "/api/mera-page":` jod do. Bas — phir se `git push`, Render khud update kar dega.
