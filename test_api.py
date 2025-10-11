import requests
import json

API_BASE_URL = "http://127.0.0.1:8000"

try:
    # Articles endpoint'ini test et
    response = requests.get(f"{API_BASE_URL}/articles?limit=20")
    
    if response.status_code == 200:
        data = response.json()
        articles = data.get('items', [])
        
        print(f"API'den {len(articles)} makale alındı")
        
        # 7.0'dan büyük önem değerine sahip olanları filtrele
        high_importance = [a for a in articles if a.get('importance_score', 0) > 7.0]
        
        print(f"\n7.0'dan büyük önem değerine sahip makale sayısı: {len(high_importance)}")
        
        if high_importance:
            print("\nÖrnekler:")
            for article in high_importance[:3]:
                print(f"\nÖnem: {article.get('importance_score')}")
                print(f"Ülke: {article.get('location', {}).get('country') or article.get('country')}")
                print(f"Başlık: {article.get('title', '')[:80]}...")
        
        print("\n✅ API çalışıyor!")
    else:
        print(f"❌ API hatası: {response.status_code}")
        
except requests.exceptions.ConnectionError:
    print("❌ API'ye bağlanılamadı. Lütfen API'yi başlatın:")
    print("   cd services/api")
    print("   uvicorn app.main:app --reload")
except Exception as e:
    print(f"❌ Hata: {e}")
