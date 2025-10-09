import pandas as pd
import json
import os

try:
    import xlsxwriter
    import openpyxl
except ImportError:
    print("Lütfen gerekli kütüphaneleri kurun: pip install pandas openpyxl xlsxwriter")
    exit()

print("Veri birleştirme işlemi başlatılıyor...")

# --- 1. DOSYA YOLLARINI TANIMLAMA ---
base_excel_file = 'data/harita_eklentisi_verileri/Kategorili_Birlestirilmis_Haber_Analizi.xlsx'
derecelendirilmis_files = [
    'data/harita_eklentisi_verileri/onem_skorlariyla_siniflandirilmis_haberler/onem_derecelendirilmis_veriler/derecelendirilmis_ekonomi.json',
    'data/harita_eklentisi_verileri/onem_skorlariyla_siniflandirilmis_haberler/onem_derecelendirilmis_veriler/derecelendirilmis_guncel.json',
    'data/harita_eklentisi_verileri/onem_skorlariyla_siniflandirilmis_haberler/onem_derecelendirilmis_veriler/derecelendirilmis_spor.json',
    'data/harita_eklentisi_verileri/onem_skorlariyla_siniflandirilmis_haberler/onem_derecelendirilmis_veriler/derecelendirilmis_dunya.json'
]
harita_baglanti_files = [
    'data/harita_eklentisi_verileri/baglanti_cizgi_haberler/baglanti_cizgi_veriler/harita_baglanti_ekonomi.json',
    'data/harita_eklentisi_verileri/baglanti_cizgi_haberler/baglanti_cizgi_veriler/harita_baglanti_guncel.json',
    'data/harita_eklentisi_verileri/baglanti_cizgi_haberler/baglanti_cizgi_veriler/harita_baglanti_spor.json',
    'data/harita_eklentisi_verileri/baglanti_cizgi_haberler/baglanti_cizgi_veriler/harita_baglanti_dunya.json'
]


# --- 2. VERİLERİ YÜKLEME ---

try:
    df_main = pd.read_excel(base_excel_file)
except FileNotFoundError:
    print(f"HATA: Ana Excel dosyası bulunamadı! Yol: {base_excel_file}")
    exit()
df_main['guid'] = df_main['guid'].astype(str)

score_list = []
for file in derecelendirilmis_files:
    try:
        with open(file, 'r', encoding='utf-8') as f:
            data = json.load(f)
            for item in data:
                if 'guid' in item and 'onem_puani' in item:
                    score_list.append({'guid': str(item['guid']), 'score': item['onem_puani']})
    except FileNotFoundError:
        print(f"UYARI: Derecelendirme dosyası bulunamadı, atlanıyor: {file}")
df_scores = pd.DataFrame(score_list)


# --- 3. SKOR BİLGİSİNİ ANA VERİ SETİNE EKLEME ---
df_final = df_main.copy()
if not df_scores.empty:
    df_final = pd.merge(df_final, df_scores, on='guid', how='left')
else:
    df_final['score'] = None


# --- 4. KONUM BİLGİSİ HAZIRLAMA  ---
location_info = df_main.set_index('location')['type'].to_dict()
turkish_cities = {loc for loc, type in location_info.items() if type == 'şehir'}


# --- 5. BAĞLANTI VERİSİNİ İŞLEME ---

def process_yer(place_obj):
    tip = place_obj.get('tip')
    ad = place_obj.get('ad')
    if tip == 'Ulke':
        return {"ulke": ad, "sehir": None}
    elif tip == 'Sehir':
        if ad in turkish_cities:
            return {"ulke": "Türkiye", "sehir": ad}
        else:
            return {"ulke": None, "sehir": ad}
    else: 
        return {"ulke": ad, "sehir": None}

guid_connections = {}
for file in harita_baglanti_files:
    try:
        with open(file, 'r', encoding='utf-8') as f:
            connections_data = json.load(f)
            for conn in connections_data:
                guid = str(conn.get('guid'))
                yerler = conn.get('yerler', [])
                
              
                if guid and len(yerler) >= 2:
                    source = process_yer(yerler[0])
                    target = process_yer(yerler[1])
                    connection_object = {'kaynak': source, 'hedef': target}
                    
                    if guid not in guid_connections:
                        guid_connections[guid] = []
                    guid_connections[guid].append(connection_object)
    except FileNotFoundError:
        print(f"UYARI: Bağlantı dosyası bulunamadı, atlanıyor: {file}")


# --- 6. BAĞLANTI BİLGİSİNİ ANA VERİ SETİNE EKLEME ---
df_final['baglantilar'] = df_final['guid'].map(guid_connections)
df_final['baglantilar'] = df_final['baglantilar'].apply(lambda x: x if isinstance(x, list) else [])


# --- 7. ÇIKTI DOSYALARINI OLUŞTURMA ---

print("\nverilerin_tamami.js dosyası oluşturuluyor...")
output_js_file = 'data/verilerin_tamami.js'
records = df_final.to_dict(orient='records')
with open(output_js_file, 'w', encoding='utf-8') as f:
    f.write('const haberVerisi = \n')
    json.dump(records, f, ensure_ascii=False, indent=2)
    f.write(';')
print(f"'{output_js_file}' başarıyla oluşturuldu.")

print("verilerin_tamami.xlsx dosyası oluşturuluyor...")
output_xlsx_file = 'data/verilerin_tamami.xlsx'
df_excel = df_final.copy()
df_excel['baglantilar'] = df_excel['baglantilar'].apply(lambda x: json.dumps(x, ensure_ascii=False, indent=2) if x else None)

writer = pd.ExcelWriter(output_xlsx_file, engine='xlsxwriter')
df_excel.to_excel(writer, sheet_name='Haberler', index=False)
workbook = writer.book
worksheet = writer.sheets['Haberler']
header_format = workbook.add_format({'bold': True, 'text_wrap': True, 'valign': 'top', 'fg_color': '#1f497d', 'font_color': 'white', 'border': 1})
category_colors = {'guncel': '#c6efce', 'spor': '#ffeb9c', 'dunya': '#bdd7ee', 'ekonomi': '#e2e2e2'}
bold_font = workbook.add_format({'bold': True})

for col_num, value in enumerate(df_excel.columns.values):
    worksheet.write(0, col_num, value, header_format)

for row_num in range(1, len(df_excel) + 1):
    category = df_excel.iloc[row_num - 1]['category']
    color = category_colors.get(category, '#ffffff')
    row_format = workbook.add_format({'bg_color': color})
    worksheet.set_row(row_num, cell_format=row_format)
    
if 'score' in df_excel.columns and not df_excel['score'].isnull().all():
    score_col_index = df_excel.columns.get_loc('score')
    top_10_percentile = df_excel['score'].quantile(0.9)
    worksheet.conditional_format(1, score_col_index, len(df_excel), score_col_index, {
        'type': 'cell', 'criteria': '>=', 'value': top_10_percentile, 'format': bold_font
    })

worksheet.set_column('C:C', 50)
worksheet.set_column('G:G', 60) 
worksheet.set_column('J:J', 50) 

writer.close()
print(f"'{output_xlsx_file}' başarıyla oluşturuldu.")
print("\nTüm işlemler tamamlandı.")