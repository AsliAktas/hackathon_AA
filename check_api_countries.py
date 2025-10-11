import urllib.request
import json

r = urllib.request.urlopen('http://127.0.0.1:8000/articles?limit=200')
data = json.loads(r.read().decode())
articles = data.get('items', [])

high = [a for a in articles if a.get('importance_score', 0) > 7.0]

print(f'{len(articles)} makale alındı')
print(f'{len(high)} yüksek önem değerli makale\n')

print("İlk yüksek önem değerli makale yapısı:")
if high:
    print(json.dumps(high[0], indent=2, ensure_ascii=False))

countries = set()
for article in high:
    # Farklı olası field'ları kontrol et
    country = None
    
    location = article.get('location')
    if isinstance(location, dict):
        country = location.get('country')
    
    if not country:
        country = article.get('country')
    
    if country:
        countries.add(country)
        print(f"\nÖnem: {article.get('importance_score')} - Ülke: {country}")
        print(f"  Başlık: {article.get('title', '')[:60]}...")

print(f'\n\nToplam {len(countries)} ülke:')
for c in sorted(countries):
    print(f"  - {c}")
