<div align="center"> <img src="./build/icon.png" alt="Test App Icon" width="110" /> <h1>Test</h1> <p> PDF formatındaki soru bankalarını ve testleri saniyeler içinde etkileşimli masaüstü testlerine dönüştüren, klasörleme, ipucu, açıklama ve 4 yanlış 1 doğruyu götüren puanlama sistemine sahip modern masaüstü uygulaması. </p> <p> <strong>Türkçe & İngilizce (TR / EN)</strong> • <strong>Karanlık & Aydınlık Mod</strong> • <strong>Çevrimdışı & AI Destekli</strong> • <strong>AI ile geliştirildi</strong> </p> </div>

<div align="center"> <img src="./build/Gemini_Generated_Image.jpeg" />

    ✨ Özellikler

PDF'den Teste Dönüştürme (Çift Modlu):

Yerel (Offline) Mod: PDF içindeki soru numaralarını, şıkları (A–E) ve cevap anahtarını otomatik olarak ayıklar.

Akıllı AI Modu (Opsiyonel): Kendi Google Gemini veya OpenAI API anahtarınızı ekleyerek karmaşık PDF'leri hatasız ayrıştırabilir, otomatik ipucu ve şık açıklamaları üretebilirsiniz.

Önizleme ve Düzenleme: İçe aktarılan her soruyu, şıkkı, doğru cevabı ve açıklamayı kaydetmeden önce veya sonra düzenleyebilirsiniz.

    Klasörleme ve Test Yönetimi:

Akordeon yapılı sol menü ile klasör oluşturma, yeniden adlandırma, silme ve test arama.

Her test kartında en son alınan puan ve çözüm bilgisi.

<div align="center"> <img src="./build/shot0.png" />

    Çalışma ve Sınav Modu:

Study Mode (Çalışma Modu): Anlık doğru/yanlış geri bildirimi, ipucu ve şık açıklamaları.

Exam Mode (Sınav Modu): Süre takipli, sonuçların en sonda açıklandığı gerçek sınav deneyimi.

İpucu ve Puanlama Sistemi (4 Yanlış 1 Doğruyu Götürür):

Soruları boş bırakabilme (boşlar net düşürmez).

<div align="center"> <img src="./build/shot2.png" />

Net ve 100 üzerinden puan hesabı:

$\text{Net} = \text{Doğru} - \frac{\text{Yanlış}}{4}$

$\text{Puan} = \max\left(0, \frac{\text{Net}}{\text{Toplam Soru}} \times 100\right)$

Klavye Kısayolları:
A–E : Şık seçimi
← / → / Enter : Sorular arası geçiş
H : İpucu kutusunu aç/kapat

    🚀 Kurulum ve Çalıştırma

Uygulamayı derlemekle uğraşmadan hemen kullanmak için [Releases](https://github.com/Karahan-code/Test/releases/latest) sayfasından **Setup** veya **Portable** sürümünü indirebilirsiniz.

    🛠️ Teknoloji Yığını

Masaüstü Çatısı: Electron

Arayüz: React + Vite + Tailwind CSS

PDF Ayrıştırma: Yerel PDF Parser + Opsiyonel AI Entegrasyonu (Google Gemini / OpenAI)

Veri Saklama: Yerel disk (JSON / SQLite)

    📄 Lisans

Bu proje kişisel kullanım ve geliştirme amacıyla oluşturulmuştur.
<!--
eklenecek v1.3.0
1- Testleri ekledikten sonra testlerin ayarlarında (3 noktalı ayar tuşu) YZ ile ipucu açıklama oluştur seçeneği olacak.
2- Arayüzde klasör içi klasörleme olacak ve home ekranında bu klasörler olacak. Klasörler renklendirilebilecek.
3- Setup dosyasıyla kurulan yeni uygulamada API key boş kalacak benim apı keyleri kullanmasınlar.
4- Testleri aynı windows dosya yöneticisinin görünüm ayarları gibi farklı görünüm ayarları olsun (tepsi card kutucuk gibi.)

eklenecek v1.4.0
1- icon.png ile açılış animasyonu oluşturulacak.
2- testleri etiketleme özelliği olacak. etiketlerin renkleri değiştirilebilecek.
4- klasör içi gruplandırma özelliği eklenecek.
-->