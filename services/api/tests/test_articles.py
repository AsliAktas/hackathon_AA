import json
from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from datetime import datetime, timezone

from app import main


def _write_importance(directory: Path, name: str, payload: list) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    (directory / f"{name}.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")


def _write_article(directory: Path, name: str, payload: dict) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    (directory / f"{name}.json").write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")


def test_articles_endpoint_normalises_payload(tmp_path, monkeypatch):
    data_dir = tmp_path / "data"
    articles_dir = data_dir / "processed" / "articles"
    sample = {
        "id": "example-001",
        "headline": "Yerel gündem: hackathon hazırlıkları",
        "description": "Anadolu Ajansı hackathon ekibi şehirde buluşuyor.",
        "categories": ["guncel"],
        "location": {"city": "Ankara", "country": "Türkiye"},
        "publish_date": "2025-09-08T12:00:00+03:00",
        "link": "https://example.com/news/001",
        "image": "https://example.com/img/001.jpg",
        "audio": "https://example.com/audio/001.mp3",
    }
    _write_article(articles_dir, "sample", sample)

    monkeypatch.setattr(main, "DATA_DIR", str(data_dir))

    client = TestClient(main.app)
    response = client.get("/articles")
    assert response.status_code == 200

    payload = response.json()
    assert payload["items"], "Beklenen makaleler dönmedi"
    article = payload["items"][0]

    assert article["guid"] == "example-001"
    assert article["title"] == sample["headline"]
    assert article["category"] == "guncel"
    assert article["city"] == "Ankara"
    assert article["country"] == "Türkiye"
    assert article["url"] == sample["link"]
    assert article["audio_url"].endswith("001.mp3")


def test_articles_endpoint_respects_filters(tmp_path, monkeypatch):
    data_dir = tmp_path / "data"
    articles_dir = data_dir / "processed" / "articles"
    _write_article(articles_dir, "istanbul", {
        "guid": "istanbul-01",
        "title": "İstanbul'da kültür sanat etkinlikleri",
        "category": "kultur",
        "location": {"city": "İstanbul", "country": "Türkiye"}
    })
    _write_article(articles_dir, "berlin", {
        "guid": "berlin-01",
        "title": "Berlin'de teknoloji fuarı",
        "category": "teknoloji",
        "location": {"city": "Berlin", "country": "Almanya"}
    })

    monkeypatch.setattr(main, "DATA_DIR", str(data_dir))

    client = TestClient(main.app)

    turkiye_resp = client.get("/articles", params={"country": "Türkiye"})
    assert turkiye_resp.status_code == 200
    assert all(item["country"] == "Türkiye" for item in turkiye_resp.json()["items"])

    berlin_resp = client.get("/articles", params={"city": "Berlin"})
    assert berlin_resp.status_code == 200
    assert len(berlin_resp.json()["items"]) == 1
    assert berlin_resp.json()["items"][0]["city"] == "Berlin"

    empty_resp = client.get("/articles", params={"category": "spor"})
    assert empty_resp.status_code == 200
    assert empty_resp.json()["items"] == []


def test_articles_endpoint_handles_missing_directory(tmp_path, monkeypatch):
    data_dir = tmp_path / "no-data"
    monkeypatch.setattr(main, "DATA_DIR", str(data_dir))

    client = TestClient(main.app)
    response = client.get("/articles")
    assert response.status_code == 200
    assert response.json()["items"] == []


def test_articles_include_importance_scores(tmp_path, monkeypatch):
    data_dir = tmp_path / "data"
    articles_dir = data_dir / "processed" / "articles"
    importance_dir = data_dir / "harita_eklentisi_verileri" / "onem_skorlariyla_siniflandirilmis_haberler" / "onem_derecelendirilmis_veriler"

    sample_guid = "imp-001"
    _write_article(articles_dir, "important", {
        "guid": sample_guid,
        "title": "Önemli haber",
        "category": "guncel",
        "location": {"country": "Türkiye"}
    })

    _write_importance(importance_dir, "derecelendirilmis_guncel", [
        {"guid": sample_guid, "onem_puani": 7}
    ])

    monkeypatch.setattr(main, "DATA_DIR", str(data_dir))
    main.get_importance_index.cache_clear()

    client = TestClient(main.app)
    response = client.get("/articles")
    assert response.status_code == 200

    payload = response.json()
    assert payload["items"], "Makale bekleniyordu"
    assert payload["items"][0]["importance_score"] == 7


def test_country_scores_endpoint_aggregates(tmp_path, monkeypatch):
    data_dir = tmp_path / "data"
    articles_dir = data_dir / "processed" / "articles"
    importance_dir = data_dir / "harita_eklentisi_verileri" / "onem_skorlariyla_siniflandirilmis_haberler" / "onem_derecelendirilmis_veriler"

    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat()

    _write_article(articles_dir, "turkiye", {
        "guid": "tr-1",
        "title": "Türkiye adına önemli gelişme",
        "category": "guncel",
        "published_at": now_iso,
        "location": {"country": "Türkiye"}
    })
    _write_article(articles_dir, "almanya", {
        "guid": "de-1",
        "title": "Almanya gündemi",
        "category": "guncel",
        "published_at": now_iso,
        "location": {"country": "Almanya"}
    })

    _write_importance(importance_dir, "derecelendirilmis_guncel", [
        {"guid": "tr-1", "onem_puani": 8},
        {"guid": "de-1", "onem_puani": 4},
    ])

    monkeypatch.setattr(main, "DATA_DIR", str(data_dir))
    main.get_importance_index.cache_clear()

    client = TestClient(main.app)
    response = client.get("/country-scores", params={"decay_days": 30})
    assert response.status_code == 200

    payload = response.json()
    countries = payload["countries"]
    assert set(countries.keys()) == {"Türkiye", "Almanya"}

    assert countries["Türkiye"]["article_count"] == 1
    assert countries["Türkiye"]["avg_importance"] == pytest.approx(8.0)
    assert countries["Almanya"]["avg_importance"] == pytest.approx(4.0)

    assert countries["Türkiye"]["normalized"] == pytest.approx(1.0, rel=1e-3)
    assert countries["Almanya"]["normalized"] == pytest.approx(0.0, abs=1e-6)
