# 🐍 Python Free Server + Free Domain

Ye server **100% free** hai — koi pip package nahi, sirf Python chahiye.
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

## Apna code add karna

`app.py` me `Handler.do_GET` me naya `elif p.path == "/api/mera-page":` jod do. Bas — phir se `git push`, Render khud update kar dega.
