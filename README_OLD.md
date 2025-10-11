# Hackathon Monorepo (Merged)

Bu repo, **Project_AA** (Python veri & TTS hattı) ile **axa** (statik site) kodlarını tek yapıda birleştirir.

```
hackathon_repo/
├─ apps/site/                               # Statik site (Sümeyye - güncel)
├─ services/data_pipeline/aa_ses/           # Veri & TTS (Aslı)
├─ services/api/                            # XP/User/Leaderboard & Articles API (Özgün)
├─ data/
│  ├─ raw/
│  │  └─ haber_verileri_ham_hepsi.json
│  ├─ haber_verileri_ham_siniflandirilmis/
│  │  ├─ dunya.json
│  │  ├─ ekonomi.json
│  │  ├─ guncel.json
│  │  └─ spor.json
│  ├─ processed/
│  │  └─ history_quiz_sorular/
│  │     └─ history_quiz_kolay_sorular_10.json  # NOT: Bu klasör/dosya güncellenecek.
│  └─ tts_out/                                  # TTS çıktı yapısı (aşağıda)
│     ├─ all/                  # Tüm kategorilerin birleşik MP3 + manifest
│     ├─ dunya/                # Dunya kategorisi MP3 + manifest
│     ├─ ekonomi/              # Ekonomi kategorisi MP3 + manifest
│     ├─ guncel/               # Guncel kategorisi MP3 + manifest
│     ├─ spor/                 # Spor kategorisi MP3 + manifest
│     ├─ verbatim/             # Tüm kategoriler için birleşik uzun metinler
│     ├─ verbatim_dunya/       # Dunya uzun/verbatim metinleri
│     ├─ verbatim_ekonomi/     # Ekonomi uzun/verbatim metinleri
│     ├─ verbatim_guncel/      # Guncel uzun/verbatim metinleri
│     └─ verbatim_spor/        # Spor uzun/verbatim metinleri
└─ infra/
```

> NOT (TTS): `tts_out/*` içeriği TTS çalıştırıldıkça doldurulacak. MP3’ler ve manifestler kategori klasörlerinde, uzun **verbatim** metinler `verbatim*` klasörlerinde tutulur.

---

## Hızlı Başlangıç

### 1) API’yi çalıştır
```bash
cd services/api
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
export DATA_DIR=../../data
uvicorn app.main:app --reload --port 8000
```

### 2) Site’yi aç
`apps/site/index.html` dosyasını bir HTTP sunucuyla aç (örn. VSCode Live Server). Gerekirse:
```html
<script>window.API_BASE="http://localhost:8000";</script>
```

### 3) JWT ile kimlik doğrulama
```bash
# Yeni kullanıcı oluştur
curl -X POST http://localhost:8000/auth/register \
	-H "Content-Type: application/json" \
	-d '{"email":"demo@example.com","password":"Sifre123","display_name":"Demo"}'

# Giriş yap (aynı kullanıcı)
curl -X POST http://localhost:8000/auth/login \
	-H "Content-Type: application/json" \
	-d '{"email":"demo@example.com","password":"Sifre123"}'

# Kimliği doğrulanmış profili getir
curl http://localhost:8000/auth/me \
	-H "Authorization: Bearer <ACCESS_TOKEN>"
```

> `ACCESS_TOKEN` değeri `register` veya `login` yanıtındaki `access_token` alanından gelir. Üretimde `API_SECRET_KEY` ortam değişkenini güçlü bir değere ayarlamayı unutmayın.

### 4) XP & Leaderboard örneği
```bash
TOKEN="<ACCESS_TOKEN>"
curl -X POST http://localhost:8000/xp \
	-H "Authorization: Bearer ${TOKEN}" \
	-H "Content-Type: application/json" \
	-d '{"verb":"quiz_correct","amount":25,"ref_id":"article:123:quiz"}'

curl http://localhost:8000/leaderboard
```

### 5) Makale uç noktası
`/articles` uç noktası `data/processed/articles/*.json` içinden veri döndürür.  
Sorgu parametreleri: `?city=...` | `?country=...`.

---

## Modüler Görev Dağılımı
- **Özgün:** `services/api` içinde XP, User, Leaderboard.
- **Aslı:** `services/data_pipeline` ve `data/` altında kategori/şehir/ülke etiketleme, TTS sağlayıcı arayüzü.
- **Sema:** Site’de harita & filtre UI; `/articles?city|country` veri bağları.
- **Sümeyye:** `apps/site` UI/UX, karakter/rozet entegrasyonu (kodlar güncel).

> İskelet mevcut kodu bozmadan taşır. İleride provider arayüzleri ve SSML şablonları ile refaktör yapılır.

---

## Docker Compose (Postgres + Redis) – Opsiyonel
```bash
cd infra
docker compose up -d
```
> Şu an API dosya tabanlı `sqlitedict` ile çalışır. Postgres/Redis için servisler hazır.

---

## Data Notları
- `data/raw/haber_verileri_ham_hepsi.json`: Tüm ham haberler.
- `data/haber_verileri_ham_siniflandirilmis/*.json`: Kategori bazında ham haberler.
- `data/tts_out/`: Kategori klasörleri MP3 + manifest; `verbatim*` klasörleri uzun metinler.  
- `data/processed/history_quiz_sorular/history_quiz_kolay_sorular_10.json`: **Güncellenecek**; yeni quiz setleri bu klasöre eklenecek.

---

## Katkı Rehberi ve PR Şablonu
- Ayrıntılar için `CONTRIBUTING.md`.
- PR açarken `.github/PULL_REQUEST_TEMPLATE.md` otomatik dolar.
