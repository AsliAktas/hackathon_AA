import json

# Dosya adları
haber_dosyasi = 'data/raw/haber_verileri_ham_hepsi.json'
sonuclar_dosyasi = 'data/harita_eklentisi_verileri/sonuclar.jsonl'
cikti_dosyasi = 'sonuclar_kategorili.jsonl'

print(f"'{haber_dosyasi}' dosyasından veriler okunuyor...")

# Haber verilerini ve kategorilerini oku
try:
    with open(haber_dosyasi, 'r', encoding='utf-8') as f:
        haber_verileri = json.load(f)
except FileNotFoundError:
    print(f"HATA: '{haber_dosyasi}' dosyası bulunamadı. Lütfen dosyanın doğru dizinde olduğundan emin olun.")
    exit()
except json.JSONDecodeError:
    print(f"HATA: '{haber_dosyasi}' dosyası geçerli bir JSON formatında değil.")
    exit()

# GUID'den kategoriye bir eşleme haritası (map) oluşturalım.
# Bu, her sonuç için tüm haberleri tekrar tekrar aramamızı önler ve işlemi hızlandırır.
guid_kategori_map = {}
for kategori, kategori_verileri in haber_verileri.items():
    if 'items' in kategori_verileri:
        for haber in kategori_verileri['items']:
            if 'guid' in haber:
                # Bir haber birden fazla kategoride olabilir (örn: guncel ve spor).
                # Bu durumda ilk bulduğumuzu atıyoruz.
                if haber['guid'] not in guid_kategori_map:
                    guid_kategori_map[haber['guid']] = kategori

print("GUID -> Kategori eşlemesi oluşturuldu.")
print(f"'{sonuclar_dosyasi}' dosyası işleniyor ve '{cikti_dosyasi}' oluşturuluyor...")

# sonuclar.jsonl dosyasını satır satır oku ve yeni dosyayı yaz
try:
    with open(sonuclar_dosyasi, 'r', encoding='utf-8') as f_sonuclar, \
         open(cikti_dosyasi, 'w', encoding='utf-8') as f_cikti:
        
        # sonuclar.jsonl içindeki her satır için işlem yap
        for satir in f_sonuclar:
            # Satırı JSON nesnesine çevir
            sonuc_objesi = json.loads(satir)
            
            # Sonuçtaki guid'i al
            guid = sonuc_objesi.get('guid')
            
            # Eğer guid haritamızda varsa, kategoriyi ekle
            if guid and guid in guid_kategori_map:
                kategori = guid_kategori_map[guid]
                sonuc_objesi['category'] = kategori
            else:
                # Eşleşme bulunamazsa bir "bilinmiyor" etiketi ekleyebiliriz
                sonuc_objesi['category'] = 'bilinmiyor'
            
            # Güncellenmiş JSON nesnesini yeni dosyaya yaz
            f_cikti.write(json.dumps(sonuc_objesi, ensure_ascii=False) + '\n')

    print(f"\nİşlem başarıyla tamamlandı!")
    print(f"Kategoriler eklenmiş yeni verileriniz '{cikti_dosyasi}' dosyasına kaydedildi.")

except FileNotFoundError:
    print(f"HATA: '{sonuclar_dosyasi}' dosyası bulunamadı. Lütfen dosyanın doğru dizinde olduğundan emin olun.")
    exit()