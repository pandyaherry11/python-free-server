# 🐍 Hari App Python Server Online

Free Python server — portfolio + TV Dekho Live + Hari Excel + VoiceKit. VoiceKit ke liye `edge-tts` chahiye; baaki apps sirf Python stdlib use karte hain.
Live URL: `https://python-free-server.onrender.com`

## Apps

| App | URL | Kya hai |
|---|---|---|
| Portfolio | `/` | 3 apps ke cards (TV Dekho Live, Hari Excel, VoiceKit) |
| TV Dekho Live | `/tv?proxy=1` | 2200+ live channels + 36 official YouTube live channels (news, business, movies) |
| Hari Excel | `/excel` | Online Excel sheet |
| VoiceKit | `/voice/` | Natural neural voices me text suno, record karo, MP3 download karo |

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
| `/` | Portfolio homepage (`index.html`) |
| `/portfolio` | Wahi portfolio page |
| `/excel` | Hari Excel (`excel.html`) |
| `/tv` | TV Dekho Live (`tv.html`) — `/tv?proxy=1` bhi chalta hai |
| `/proxy?url=...` | TV streams / HLS playlist proxy |
| `/api/live/channels` | 36 official YouTube live channels ki list |
| `/api/live/<key>` | Channel ka current live videoId + embed URL |
| `/voice` | VoiceKit — type/hear/record aur natural neural MP3 download |
| `/api/voices` | Neural voice list (bundled `voice/voices.json`) |
| `/api/tts` | Neural audio (POST JSON: text, voice, rate, pitch) |
| `/api/health` | Server zinda hai? check |
| `/api/time` | Abhi ka time (UTC) |
| `/api/echo?msg=hello` | Jo bhejo, wahi wapas |
| `POST /api/echo` | JSON bhejo, wapas milega |

## TV Dekho Live

`tv.html` me saare original channels hain + 36 naye official YouTube live channels (26 news/business + 10 movies).
YouTube wale channels ka live video ID `/api/live/<key>` se milta hai (60 sec cache, official channel ke `@handle/live` page se). Koi Jio ID / login nahi chahiye.

## VoiceKit

`/voice/` par VoiceKit chalega: type/hear, mic/STT, recording, aur neural MP3 download. Uske liye `voice/` folder aur `edge-tts` package zaroori hai; TV/Excel ke liye nahi.
VoiceKit ka naya frontend (`voice/index.html`, `voice/app.js`, `voice/styles.css`) default me **"✨ Auto — Best Natural"** voice use karta hai (Hinglish → Neerja Expressive, Devanagari → Swara, English → Ava/Emma/Andrew/Brian multilingual). Server `/api/voices` ke liye bundled voice list aur `/api/tts` ke liye edge-tts use karta hai.

## Apna code add karna

`app.py` me `Handler.do_GET` me naya `elif p.path == "/api/mera-page":` jod do. Bas — phir se `git push`, Render khud update kar dega.
