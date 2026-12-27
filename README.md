# Sokak Asistanı (demo)

Telefonun kamerasından gerçek zamanlı nesne tespiti yapar, önemli olanı Türkçe sesle söyler. Tarayıcıda çalışır, kurulum istemez. Görüntü cihazdan çıkmaz.

## Çalıştırma

**Bilgisayarda:** Bu klasörde `python -m http.server 8000` yazın, Chrome'da `http://localhost:8000` adresini açın. `index.html` dosyasına çift tıklamak çalışmaz.

**Telefonda (GitHub Pages):** Kamera yalnızca https adresinde açılır.
1. GitHub'da yeni, herkese açık bir depo açın.
2. "Add file > Upload files" ile bu klasördeki her şeyi (`ort` ve `testler` klasörleriyle) sürükleyip bırakın. En büyük dosya 20 MB'tır, 25 MB sınırına takılmaz.
3. Settings > Pages > Branch: `main`, klasör `/ (root)`, Save.
4. Birkaç dakika sonra çıkan adresi telefonda Chrome ile (iPhone'da Safari) açın.
5. Sayfayı bir kez internetliyken açıp modelin yüklenmesini bekleyin. Sonra internetsiz de açılır.

Android'de Türkçe konuşma için: Ayarlar > Erişilebilirlik > Metin okuma > Türkçe ses verisi.

## Dosyalar

| Dosya | Görevi |
|---|---|
| `isci.js` | Modeli çalıştırır (WebGPU, yoksa WASM). Açılışta `ornek.jpg` ile öz sınama yapar |
| `karar.js` | Takip, zamansal doğrulama (5 karede 3), yakınlık bandı, yön, uyarı önceliği |
| `app.js` | Kamera, ses, titreşim, çizim, ölçüm kaydı |
| `sw.js` | Çevrimdışı çalışma |
| `testler/karar.test.js` | `node testler/karar.test.js` |

`hizli.onnx`: YOLO26n, COCO sınıfları. `kapsamli.onnx`: YOLOE-26s, metinle tanımlanmış 30 sokak sınıfı. Yeni bir sınıf eklemek için model eğitmeden `model_hazirla.py` içindeki listeyi değiştirip modeli yeniden üretin, aynı adı `isci.js` ve `karar.js` içine de yazın.

## Bilinen sınırlar

- Uzaklık, nesnenin tipik boyundan hesaplanan kaba bir tahmindir ve şerit metreyle doğrulanmamıştır. Bu yüzden sayı değil "yakın / çok yakın" söylenir.
- İnce direkler, kaldırım kenarı, çukur ve merdiven sık kaçırılır.
- Trafik ışığının rengini söylemez, "yol açık" demez.
- Araştırma prototipidir. Görme engelli biriyle gerçek trafikte denenmemelidir.

## Lisans

Modeller Ultralytics'e aittir (AGPL-3.0). Depo herkese açık olmalı ve kaynak belirtilmelidir. ONNX Runtime Web: MIT.
