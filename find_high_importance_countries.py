import json
import os

# Processed articles dosyasından oku
articles_path = r"c:\Users\s_com\hackathon_AA\data\processed\articles\articles.json"

# 7.0'dan büyük önem puanına sahip haberler ve ülkeleri
high_importance_countries = set()
high_importance_news = []

with open(articles_path, 'r', encoding='utf-8') as f:
    articles = json.load(f)
    
for article in articles:
    importance = article.get('importance_score', 0)
    if importance > 7.0:
        location = article.get('location', {})
        country = location.get('country') if isinstance(location, dict) else None
        
        high_importance_news.append({
            'title': article.get('title', ''),
            'importance_score': importance,
            'country': country,
            'city': location.get('city') if isinstance(location, dict) else None,
            'summary': article.get('summary', '')[:100] + '...' if len(article.get('summary', '')) > 100 else article.get('summary', '')
        })
        
        if country:
            high_importance_countries.add(country)

print(f"7.0'dan büyük önem puanına sahip haber sayısı: {len(high_importance_news)}")
print(f"\nİlgili ülke sayısı: {len(high_importance_countries)}")
print(f"\nÜlkeler:")
for country in sorted(high_importance_countries):
    print(f"  - {country}")

print(f"\n\nDetaylı Haberler:")
for news in high_importance_news[:20]:  # İlk 20'yi göster
    print(f"\nÖnem Puanı: {news['importance_score']}")
    print(f"Ülke: {news['country']}")
    print(f"Şehir: {news['city'] or 'Yok'}")
    print(f"Başlık: {news['title']}")

# JSON olarak da kaydet
output = {
    'countries': sorted(list(high_importance_countries)),
    'count': len(high_importance_countries),
    'news': high_importance_news
}

output_path = r"c:\Users\s_com\hackathon_AA\high_importance_countries.json"
with open(output_path, 'w', encoding='utf-8') as f:
    json.dump(output, f, ensure_ascii=False, indent=2)

print(f"\n\nSonuçlar kaydedildi: {output_path}")
