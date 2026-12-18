<div align="center"> <img src="./build/icon.png" alt="Test App Icon" width="110" /> <h1>Test</h1> <p> PDF formatındaki soru bankalarını ve testleri saniyeler içinde etkileşimli masaüstü testlerine dönüştüren, klasörleme, ipucu, açıklama ve 4 yanlış 1 doğruyu götüren puanlama sistemine sahip modern masaüstü uygulaması. </p> <p> <strong>Türkçe & İngilizce (TR / EN)</strong> • <strong>Karanlık & Aydınlık Mod</strong> • <strong>Çevrimdışı & AI Destekli</strong> </p> </div>

✨ Özellikler

PDF'den Teste Dönüştürme (Çift Modlu):

Yerel (Offline) Mod: PDF içindeki soru numaralarını, şıkları (A–E) ve cevap anahtarını otomatik olarak ayıklar.

Akıllı AI Modu (Opsiyonel): Kendi Google Gemini veya OpenAI API anahtarınızı ekleyerek karmaşık PDF'leri hatasız ayrıştırabilir, otomatik ipucu ve şık açıklamaları üretebilirsiniz.

Önizleme ve Düzenleme: İçe aktarılan her soruyu, şıkkı, doğru cevabı ve açıklamayı kaydetmeden önce veya sonra düzenleyebilirsiniz.

Klasörleme ve Test Yönetimi:

Akordeon yapılı sol menü ile klasör oluşturma, yeniden adlandırma, silme ve test arama.

Her test kartında en son alınan puan ve çözüm bilgisi.

Çalışma ve Sınav Modu:

Study Mode (Çalışma Modu): Anlık doğru/yanlış geri bildirimi, ipucu ve şık açıklamaları.

Exam Mode (Sınav Modu): Süre takipli, sonuçların en sonda açıklandığı gerçek sınav deneyimi.

İpucu ve Puanlama Sistemi (4 Yanlış 1 Doğruyu Götürür):

Soruları boş bırakabilme (boşlar net düşürmez).

Net ve 100 üzerinden puan hesabı:

$\text{Net} = \text{Doğru} - \frac{\text{Yanlış}}{4}$

$\text{Puan} = \max\left(0, \frac{\text{Net}}{\text{Toplam Soru}} \times 100\right)$

Görünüm ve Dil Seçeneği:

Anlık Dark Mode / Light Mode geçişi.

Anlık EN / TR dil desteği.

Klavye Kısayolları:

A–E : Şık seçimi

← / → / Enter : Sorular arası geçiş

H : İpucu kutusunu aç/kapat

📸 Ekran Görüntüleri

Soru Çözme, Anlık Geri Bildirim ve İpucu



Ana Ekran (Türkçe Arayüz ve Klasörler)



PDF İçe Aktarma ve Düzenleme



Mod Seçimi (Study Mode / Exam Mode)



Ayarlar (Tema, Dil ve Smart AI)



🚀 Kurulum ve Çalıştırma

# Depoyu klonlayın
git clone https://github.com/<kullanici-adi>/<repo-adi>.git
cd <repo-adi>

# Bağımlılıkları yükleyin
npm install

# Geliştirme modunda çalıştırın
npm run dev

Masaüstü Uygulaması Olarak Paketleme (Windows)

npm run build

Oluşturulan kurulum dosyası veya taşınabilir uygulama dist/ klasörü altında yer alır.

🛠️ Teknoloji Yığını

Masaüstü Çatısı: Electron

Arayüz: React + Vite + Tailwind CSS

PDF Ayrıştırma: Yerel PDF Parser + Opsiyonel AI Entegrasyonu (Google Gemini / OpenAI)

Veri Saklama: Yerel disk (JSON / SQLite)

📄 Lisans

Bu proje kişisel kullanım ve geliştirme amacıyla oluşturulmuştur.