# 🎪 Festival Entry Pass

Ek festival entry pass app jisme:

- **Admin (Ticket Counter):** user ka mobile number aur Male / Female / Children ki ginti daal kar ticket banata hai (payment apne UPI QR se check karne ke baad).
- **Counter QR:** ek fixed QR jo counter par chipka hota hai. User usse scan karke apne mobile par ticket PDF download karta hai.
- **Guard (Gate):** ticket ka QR scan karke entry deta hai. Ticket sirf **ek baar** chalega; dobara scan par "ALREADY USED".
- **Ticket par:** festival ka naam, address, mobile number, ticket price (total = per person rate × kul log), Male / Female / Children ki ginti, date, time, ticket number aur QR code. Ticket par user ka naam nahi hota. Date/time ticket banate waqt ka **current date/time auto** hota hai.
- **Payment QR app me nahi hai:** admin apna UPI QR (PhonePe/GPay/Paytm) khud counter par bahar chipkata hai. Payment aane par hi app me "Payment mil gaya → Ticket banao" dabata hai.

Koi "user app" nahi hai — user sirf apne phone ke browser se counter QR scan karke ticket leta hai.

---

## 1. Chalao kaise

Zaroorat: **Node.js 18+** (is computer par Node 24 hai).

```bash
npm install
npm start
```

Phir browser me kholein: **http://localhost:3000**

Server start hone par terminal me LAN address bhi dikhte hain (jaise `http://192.168.x.x:3000`).

**Counter QR phone se kholne ke liye:** Admin page ko `localhost` se kholne par Counter QR / Poster me apne aap is computer ka **Wi-Fi (LAN) address** wala link aa jata hai (jaise `http://192.168.31.68:3000/pickup`). Phone ko **isi Wi-Fi** par rakh kar QR scan karein — `/pickup` khul jayega aur ticket PDF download ho jayegi. Agar phone par page na khule to Windows Firewall me Node.js ko allow karein (Private network). Network badalne par ye address badal sakta hai. User ke apne mobile data par kholne ke liye website ko internet par host karna hoga (neeche steps).

### Logins (pehli baar ke liye default)

| Role  | Username | Password (fresh DB) | Page              |
|-------|----------|---------------------|-------------------|
| Admin | `admin`  | `admin123`          | `/admin`          |
| Guard | `guard`  | `guard123`          | `/guard`          |

> Note: Is computer par public internet par lagane se pehle passwords badal diye gaye hain (naye passwords alag se diye hain). Neeche wala script sirf fresh DB ke default batata hai.

Password badalne ke liye (server restart karna zaroori hai):

```bash
node scripts/set-password.js admin nayaPassword
node scripts/set-password.js guard nayaPassword
```

---

## 2. Pages

| URL       | Kaam |
|-----------|------|
| `/`       | Home — Admin, Guard, Pickup ke links |
| `/admin`  | Admin counter — ticket banayein, festival details badlein, counter QR/poster print karein, tickets list dekhein |
| `/guard`  | Guard gate — camera se QR scan karke entry dein |
| `/pickup` | User ka ticket pickup — mobile number daal kar ticket PDF download |
| `/poster` | Counter QR ka printable poster (Admin se khulta hai) |

### Festival details
Abhi ye details lagi hain (Admin → **Festival Details** se kabhi bhi badal sakte hain):

- Naam: `D. J. Amusement Present Titanic 2027 Festival`
- Address: `Irwin Christian Ground, Kolhapur, Maharashtra`
- Ticket price (per person): `₹100` (apna price daal dein)

Ticket ka **total price** = per person price × kul log (Male + Female + Children).
Date/time Admin ko dalna nahi padta — ticket banate waqt ka current date aur time ticket par apne aap aa jata hai.
Ticket banate waqt ke festival details (naam, address, rate) ticket par save ho jaate hain. Baad me details badalne se purane tickets (PDF) nahi badalte.

---

## 3. Kaam kaise karta hai (Step by step)

### Admin (Counter)
1. `/admin` par login karein.
2. User apna **mobile number** aur **Male / Female / Children ki ginti** batata hai.
3. User payment apne UPI QR se karta hai (jo aapne counter par bahar chipkaya hai).
4. Aap apne UPI app me payment check karein → app me mobile number + Male/Female/Children ki ginti daal kar **"Payment mil gaya → Ticket banao"** dabayein. Total price apne aap dikh jata hai (per person rate × kul log).
5. Ticket ban jata hai. Ab user **Counter QR** scan karega → `/pickup` page khulega → apna mobile number daalega → **Download Ticket (PDF)**.
6. Admin → **"Poster kholein / Print karein"** se counter QR ka poster print karke counter par chipka dein.

### Guard (Gate)
1. `/guard` par login karein. Pehli baar internet chahiye (offline key aur used tickets save karne ke liye).
2. Phone ka camera ticket ke QR par rakhein.
3. Result:
   - 🟢 **ENTRY ALLOWED** — ticket sahi hai, entry de dein, ticket used ho gaya.
   - 🟠 **ALREADY USED** — ye ticket pehle use ho chuka hai, entry na dein.
   - 🔴 **INVALID TICKET** — fake/galat QR, entry na dein.
4. "Agla Scan karein" dabayein.

### Ticket pickup (User)
1. Counter par chipka QR phone se scan karein → `/pickup` khulega.
2. Wahi 10-digit mobile number daalein jo counter par bataya tha.
3. Apni ticket ka **Download Ticket (PDF)** dabayein. PDF phone me save ho jayegi (print bhi kar sakte hain).

---

## 4. Bina internet (Offline) guard verification

- Guard ke page ka QR verification **bina internet bhi** chalta hai (ek baar online login/load hone ke baad).
- Ticket ke QR me ek **secret signature** hota hai. Guard ka phone usi signature se QR verify karta hai — internet ki zaroorat nahi.
- Offline me use hui tickets guard ke phone me save rehti hain; internet wapas aate hi server par **sync** ho jaati hain.
- **Dhyan rahe:**
  - Agar gate par **ek hi guard phone** hai to one-time use bilkul pakka hai.
  - Agar **kai guard phones** hain aur internet band hai, to ek phone par used ticket doosre phone par "unused" dikh sakta hai (wo offline ek dusre se baat nahi kar sakte). Internet ho to sab turant sync rehta hai.
  - Offline mode, PWA install aur **phone ka camera** sirf **HTTPS** ya `localhost` par kaam karta hai. Isliye asli use ke liye website ko HTTPS par host karein (neeche steps).

---

## 5. Data / Backup

- Saara data ek hi file me hai: **`data/db.json`** (tickets, festival details, logins, sessions, secret key).
- **Backup:** festival se pehle/baad me `data/db.json` ki copy rakh lein.
- **Fresh shuru karna ho:** server band karke `data/db.json` delete karein, phir `npm start` — default logins aur example festival details wapas aa jayengi (purane tickets khatam).

---

## 6. Asli use ke liye online host kaise karein (free options)

Abhi app `localhost` par chal rahi hai. User ke phone par counter QR se site kholne ke liye website ka **internet par HTTPS** par hona zaroori hai.

### ✅ Live deployment (Render — free)

- **URL:** https://festival-entry-pass.onrender.com
  - Admin: https://festival-entry-pass.onrender.com/admin
  - Guard: https://festival-entry-pass.onrender.com/guard
  - Pickup: https://festival-entry-pass.onrender.com/pickup
  - Poster: https://festival-entry-pass.onrender.com/poster
- **GitHub repo:** https://github.com/adsramish-cell/festival-pass (public — Render free plan private repo ke liye GitHub connect maangta hai; is repo me koi password/secret nahi hai, sirf code hai)
- **Render dashboard:** https://dashboard.render.com/web/srv-dcnkjb56e07s738a0rp0 (free plan, Singapore, `main` par push = auto deploy)
- **Logins (env vars se):** Admin `admin` / `Admin@Titanic2027` · Guard `guard` / `Guard@Titanic2027`

> Neeche wale Cloudflare Tunnel aur manual Render steps sirf reference ke liye hain.

### Turant free public HTTPS link (Cloudflare Tunnel — is computer se)

Is computer par `cloudflared` installed hai. Server chalte hue ye command chalayein:

```powershell
& "C:\Program Files (x86)\cloudflared\cloudflared.exe" tunnel --url http://localhost:3000 --no-autoupdate
```

Terminal me ek free link milega, jaise `https://kuch-random-shabd.trycloudflare.com` (koi account/domain kharidne ki zaroorat nahi — free HTTPS + domain).

- Is link par `/admin`, `/guard`, `/pickup`, `/poster` sab kaam karte hain; phone camera aur PWA ke liye HTTPS sahi hai.
- Admin page ko **is public link se kholein** → Counter QR / Poster me apne aap yahi public link wala QR ban jayega → poster print karein. (Localhost se kholne par QR me Wi-Fi IP aata hai, jo sirf ghar ke Wi-Fi par chalega.)
- **Dhyan rahe:** ye link tab tak chalega jab tak ye computer ON hai aur server + cloudflared chal rahe hain. Cloudflared band/restart ya internet badalne par URL badal jata hai. Festival ke din computer ko ON (sleep off) rakhein. Permanent stable domain ke liye neeche Render/GitHub wala tarika ya Cloudflare named tunnel + apna domain chahiye.

### Permanent free option: Render (GitHub account chahiye)

1. Is folder ko GitHub par push karein (`node_modules/` aur `data/` `.gitignore` me hain, wo upload nahi honge).
2. [render.com](https://render.com) par account banayein → **New → Web Service** → apna GitHub repo select karein.
3. Settings (ya repo me `render.yaml` hai to **New → Blueprint** se direct ye settings aa jayengi):
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free (ya paid agar disk chahiye)
   - **Environment Variables:** `ADMIN_PASSWORD` aur `GUARD_PASSWORD` set karein (fresh hosted DB inhi passwords ke saath banega, default `admin123`/`guard123` nahi).
4. Deploy hone ke baad aapko URL milega, jaise `https://festival-pass.onrender.com`.
5. Us URL par `/admin` kholein → Counter QR me apne aap wahi domain wala QR ban jayega → Poster print karein.
6. Guard ke phone par `https://.../guard` kholein → login karein → browser menu → **"Add to Home screen"** se app ki tarah install ho jayegi.

**Zaroori baatein (free hosting):**
- Free Render instance **15 min inactivity ke baad so jata hai** (pehli baar khulne me 30–60 sec lag sakte hain). Festival ke din service ko active rakhein.
- Free instance par **disk permanent nahi hota** — redeploy/restart par `data/db.json` reset ho sakta hai. Permanent data ke liye Render **Disk** (paid) ya kisi VPS par host karein.
- Host karne se pehle **default passwords zaroor badlein** (`scripts/set-password.js`).
- Doosra option: laptop par hi chala kar **Cloudflare Tunnel / ngrok** se HTTPS URL banayein (laptop chalna zaroori).

---

## 7. PWA (app ki tarah install)

- Site HTTPS ya localhost par khulne par browser me **"Install app / Add to Home screen"** option aata hai.
- Once installed, guard wala page offline bhi khulta hai aur camera scan karta hai.

---

## 8. Project files

```
server.js              Node/Express server + API
src/db.js              JSON database (data/db.json), logins
src/tickets.js         QR sign/verify, ticket PDF, date/time formatting
public/index.html      Home
public/admin.html      Admin counter (+ js/admin.js)
public/guard.html      Guard gate scanner (+ js/guard.js, js/sha256.js, vendor/jsQR.js)
public/pickup.html     User ticket pickup (+ js/pickup.js)
public/poster.html     Printable counter QR poster (+ js/poster.js)
public/js/common.js    Shared helpers, service worker registration
public/sw.js           Service worker (offline app shell)
public/manifest.webmanifest, public/icons/  PWA manifest + icons
scripts/gen-icons.js   Icons dobara banane ke liye
scripts/set-password.js  Password badalne ke liye
data/db.json           Runtime data (pehli baar server chalne par banta hai)
```

---

## 9. Chhoti limitations (jaanni ho to)

- Ticket pickup sirf **mobile number** se hota hai (koi OTP nahi). Jise number pata ho wo us number ki ticket download kar sakta hai.
- Payment app ke andar nahi hoti — admin apne UPI app se check karta hai (yehi design tay hua tha).
- Ticket par date/time ticket banate waqt ka auto current date/time print hoti hai; ticket kisi khaas time window tak valid nahi hai — sirf ek baar use hota hai.
