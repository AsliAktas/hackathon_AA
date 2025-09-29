# Katkı Rehberi (CONTRIBUTING)

## 1) Akış (Git branching)
- **Kısa ömürlü feature dalları**: `feat/…`, `fix/…`, `chore/…`, `docs/…`, `refactor/…`, `test/…`.
- Ana dal: `main`. PR ile birleşim, **squash merge** kullanın.
- Çakışma riskini azaltmak için dalları küçük ve odaklı tutun.

## 2) Commit mesajları (Conventional Commits)
- `feat(xp): add idempotent ref_id check`
- `fix(api): prevent double scoring`
- `docs(readme): add quickstart for windows`

## 3) Kod kalitesi ve stil
- **Python**: `black`, `isort`, `flake8` (opsiyonel). Sanal ortam `.venv`.
- **Frontend**: Eğer Node tarafı eklenirse `eslint` + `prettier`.
- Büyük medya dosyaları **Git LFS** ile takip edilmeli (`*.mp3`, `*.wav`).

## 4) Çalıştırma (lokal)
- API (FastAPI):
  ```bash
  cd services/api
  python -m venv .venv && . .venv/bin/activate
  pip install -r requirements.txt
  export DATA_DIR=../../data
  uvicorn app.main:app --reload --port 8000
  ```
- Site:
  - `apps/site/index.html` → Live Server veya `python -m http.server 5500`

## 5) Docker Compose (opsiyonel)
- `infra/compose.yaml` altında **Postgres** ve **Redis** servisleri hazırdır.
  ```bash
  cd infra
  docker compose up -d
  ```
- API şu an **dosya tabanlı depolama (sqlitedict)** kullanır.
  - İleride Postgres kullanımına geçiş için `services/api` içinde migration ve bağlantı katmanı eklenecek.
  - Redis, rate-limit / queue / cache gibi görevler için ayrılmıştır.

## 6) PR süreci
- **Issue** açın ve kabul kriterlerini yazın.
- PR'da:
  - Ne değişti? Neden?
  - Test/Doğrulama adımları
  - Geriye dönük uyum notu
- En az 1 ekip arkadaşından onay sonrası squash merge.

## 7) Güvenlik ve veri
- Kişisel veriler (KVKK/GDPR) için test verisi kullanın.
- API anahtarları `.env` ile yönetilmeli; repoya koymayın.
