import json
from pathlib import Path

from fastapi.testclient import TestClient

from app import main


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
