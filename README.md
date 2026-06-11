# CHROMA API — deploy ke Railway

Backend ini yang bikin demo dashboard jalan. Tanpa ini, tombol Analyze error.

## 1. Supabase (sekali setup)
1. Buat project Supabase baru.
2. SQL Editor → paste isi `schema.sql` → Run. (bikin tabel + RPC `chroma_quota`)
3. Catat: Project URL + `service_role` key (Settings → API).

## 2. OpenRouter
- Ambil API key di openrouter.ai → Keys. (format `sk-or-...`)
- Pastikan ada saldo / model `anthropic/claude-haiku-4.5` aktif.

## 3. Railway
1. New Project → Deploy from GitHub (push folder `api/` ke repo `github.com/chromalabsAI/chroma-api`) atau Railway CLI.
2. Set Variables:
   - `OPENROUTER_API_KEY` = sk-or-...
   - `SUPABASE_URL` = https://xxxx.supabase.co
   - `SUPABASE_SERVICE_KEY` = eyJ...
   - `DAILY_LIMIT` = 40   (opsional, default 40)
   - `PORT` → otomatis dari Railway, jangan diisi manual.
3. Build/start sudah ada di package.json (`npm run build` → `npm start`).
4. Deploy. Domain jadi: `chromalabsai-api-production.up.railway.app`
   - Kalau domainnya beda, update `api` di frontend `config.js`.

## 4. Tes
```
curl https://<domain>/health
# → {"ok":true,"model":"anthropic/claude-haiku-4.5"}

curl -X POST https://<domain>/analyze \
  -H "Content-Type: application/json" \
  -d '{"subject":"SolStorm"}'
# → JSON palette + mood + axes
```

## Catatan
- CORS sudah `origin:true` (semua origin) — aman buat demo. Mau ketat? ganti ke `origin:"https://chromalabsai.xyz"`.
- Quota per-IP 40/hari (reset harian via tabel `chroma_usage`). Ubah lewat `DAILY_LIMIT`.
- Kalau Supabase nggak di-set, backend tetap jalan tapi tanpa rate-limit (cocok buat tes lokal).

## Git credential note
Inget isu `playnibbi` cached account — kalau push ke repo chromalabsAI ketolak, pakai token-in-URL atau `gh auth switch`.
