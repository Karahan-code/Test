export type Lang = 'tr' | 'en';

export interface DemoOption {
  key: 'A' | 'B' | 'C' | 'D' | 'E';
  text: string;
  explanation: string;
}

export interface DemoQuestion {
  id: string;
  tag: string;
  stem: string;
  options: DemoOption[];
  correct: 'A' | 'B' | 'C' | 'D' | 'E';
  hint: string;
  generalExplanation: string;
}

export interface FeatureCardCopy {
  badge: string;
  title: string;
  desc: string;
  highlights: string[];
}

export interface GalleryTabCopy {
  id: 'dashboard' | 'quiz' | 'import' | 'statistics' | 'settings';
  label: string;
  title: string;
  caption: string;
  file: string;
}

export interface FaqItemCopy {
  q: string;
  a: string;
}

export interface SiteCopy {
  nav: {
    features: string;
    demo: string;
    gallery: string;
    download: string;
    changelog: string;
    faq: string;
    cta: string;
    github: string;
    switchTheme: string;
    switchLang: string;
  };
  hero: {
    badgeSuffix: string;
    downloadsLabel: string;
    titleLine1: string;
    titleHighlight: string;
    subtitle: string;
    ctaSetup: string;
    ctaSetupSub: string;
    ctaPortable: string;
    ctaPortableSub: string;
    viewGithub: string;
    pills: {
      pdf: string;
      scoring: string;
      hints: string;
      pack: string;
      offline: string;
    };
    windowCaption: string;
  };
  transform: {
    eyebrow: string;
    title: string;
    subtitle: string;
    pdfHeader: string;
    pdfWatermark: string;
    pdfKeyTitle: string;
    quizBadge: string;
    quizCorrect: string;
    quizHintLabel: string;
    quizHintText: string;
    quizQuestion: string;
    quizOptions: [string, string, string, string];
    quizExpl: string;
    steps: Array<{ num: string; title: string; desc: string }>;
  };
  demo: {
    eyebrow: string;
    title: string;
    subtitle: string;
    tipRightClick: string;
    hintBtn: string;
    explainBtn: string;
    nextBtn: string;
    finishBtn: string;
    correctBadge: string;
    wrongBadge: string;
    hintTitle: string;
    explanationTitle: string;
    eliminatedTag: string;
    resultTitle: string;
    resultSubtitle: string;
    metricCorrect: string;
    metricWrong: string;
    metricBlank: string;
    metricNet: string;
    metricScore: string;
    formulaNote: string;
    retryBtn: string;
    downloadBtn: string;
    questions: DemoQuestion[];
  };
  features: {
    eyebrow: string;
    title: string;
    subtitle: string;
    cards: {
      pdf: FeatureCardCopy;
      ai: FeatureCardCopy;
      modes: FeatureCardCopy;
      folders: FeatureCardCopy;
      analytics: FeatureCardCopy;
      extras: FeatureCardCopy;
    };
    svgTargetLabel: string;
    svgTrendLabel: string;
  };
  gallery: {
    eyebrow: string;
    title: string;
    subtitle: string;
    zoomHint: string;
    closeLightbox: string;
    tabs: GalleryTabCopy[];
  };
  download: {
    eyebrow: string;
    title: string;
    subtitle: string;
    recommended: string;
    noInstall: string;
    setupTitle: string;
    setupDesc: string;
    setupBullets: string[];
    setupBtn: string;
    portableTitle: string;
    portableDesc: string;
    portableBullets: string[];
    portableBtn: string;
    allReleases: string;
    smartScreenTitle: string;
    smartScreenDesc: string;
    smartScreenWindowTitle: string;
    smartScreenBody: string;
    smartScreenAppLine: string;
    smartScreenPubLine: string;
    smartScreenMoreInfo: string;
    smartScreenRunAnyway: string;
    smartScreenDontRun: string;
    smartScreenStep1: string;
    smartScreenStep2: string;
    privacyBanner: string;
  };
  changelog: {
    eyebrow: string;
    title: string;
    subtitle: string;
    latestBadge: string;
    viewRelease: string;
    allReleases: string;
    noNotes: string;
    fallbackBullets: string[];
  };
  faq: {
    eyebrow: string;
    title: string;
    subtitle: string;
    items: FaqItemCopy[];
  };
  ctaFooter: {
    title: string;
    subtitle: string;
    btnSetup: string;
    btnGithub: string;
    links: {
      github: string;
      changelog: string;
      releases: string;
      issues: string;
      license: string;
    };
    madeBy: string;
  };
}

export const copy: Record<Lang, SiteCopy> = {
  tr: {
    nav: {
      features: 'Özellikler',
      demo: 'Canlı Demo',
      gallery: 'Ekranlar',
      download: 'İndir',
      changelog: 'Yenilikler',
      faq: 'SSS',
      cta: 'İndir',
      github: 'GitHub',
      switchTheme: 'Temayı değiştir',
      switchLang: 'Dili değiştir',
    },
    hero: {
      badgeSuffix: 'Açık Kaynak · Tamamen Ücretsiz',
      downloadsLabel: 'indirme',
      titleLine1: "Çıkmış sınav PDF'lerini",
      titleHighlight: 'saniyeler içinde etkileşimli teste dönüştür.',
      subtitle:
        'AÖF, KPSS, YKS ve üniversite öğrencileri için sıfır reklam, sıfır üyelik ve %100 çevrimdışı çalışan Windows masaüstü uygulaması. Çift sütunlu Türkçe PDF desteği, ipuçları, şık açıklamaları ve 4Y = 1D puanlama.',
      ctaSetup: 'Windows için İndir (Setup)',
      ctaSetupSub: 'Otomatik güncellemeli kurulum',
      ctaPortable: 'Portable (.exe) İndir',
      ctaPortableSub: 'Kurulumsuz tek dosya',
      viewGithub: "GitHub'da İncele",
      pills: {
        pdf: 'PDF → Test',
        scoring: '4Y = 1D',
        hints: 'İpucu mevcut',
        pack: '.testpack',
        offline: 'Çevrimdışı',
      },
      windowCaption: 'Test v1.8.0 — Ana Sayfa (Koyu Mod)',
    },
    transform: {
      eyebrow: 'AKILLI PDF DÖNÜŞTÜRME MOTORU',
      title: 'Karmaşık sınav PDF’inden tertemiz test ekranına.',
      subtitle:
        'Aşağı kaydır ve çift sütunlu, filigranlı, yatay cevap anahtarlı bir AÖF sınav PDF’inin nasıl kusursuz bir etkileşimli soruya dönüştüğünü izle.',
      pdfHeader: '2023 GÜZ DÖNEM SONU - A',
      pdfWatermark: 'Örnek Sınav Filigranı',
      pdfKeyTitle: 'A Grubu Cevap Anahtarı',
      quizBadge: '1 / 20 · Çalışma Modu',
      quizCorrect: 'Doğru!',
      quizHintLabel: 'İpucu',
      quizHintText: 'İngilizce “eklenti” kelimesinin karşılığını düşün.',
      quizQuestion:
        "CraftCMS'nin istenilen yönde işlevler kazanması için kullanılacak eklenti dosyaları aşağıdaki klasörlerin hangisinde bulunur?",
      quizOptions: ['Templates', 'Storage', 'Plugins', 'Backups'],
      quizExpl: 'Doğru: Eklenti dosyaları CraftCMS proje dizinindeki Plugins klasöründe yer alır.',
      steps: [
        {
          num: '01',
          title: 'Çift sütun & filigran temizleme',
          desc: 'MuPDF tabanlı koordinat motoru çapraz filigranları, üst/alt bilgi metinlerini ve özel Türkçe font kaymalarını otomatik temizler.',
        },
        {
          num: '02',
          title: 'Yatay cevap anahtarı eşleştirme',
          desc: 'A ve B kitapçıklarını ayırır; satır/sütun hizalı yatay cevap anahtarlarını X-koordinatı ile kayma olmadan eşleştirir.',
        },
        {
          num: '03',
          title: 'İpucu & şık açıklamaları',
          desc: 'İster Akıllı YZ ile ister API anahtarı olmadan metinden tek tıkla her şık için açıklama ve ipucu ekle.',
        },
      ],
    },
    demo: {
      eyebrow: 'CANLI ETKİLEŞİMLİ ÖNİZLEME',
      title: 'İndirmeden şimdi dene.',
      subtitle:
        'Masaüstü uygulamasındaki gerçek soru çözme deneyimini tarayıcında test et. Cevap ver, ipucu aç, şık ele ve 4Y = 1D puanını anında gör.',
      tipRightClick: 'İpucu: Bir şıkkı elemek için üzerine sağ tıkla!',
      hintBtn: 'İpucu',
      explainBtn: 'Açıkla',
      nextBtn: 'Sonraki',
      finishBtn: 'Testi Bitir',
      correctBadge: 'Doğru!',
      wrongBadge: 'Yanlış',
      hintTitle: 'İpucu',
      explanationTitle: 'Genel Açıklama',
      eliminatedTag: 'Elendi',
      resultTitle: 'Mini Deneme Sonucu',
      resultSubtitle: 'Gerçek 4 yanlış 1 doğruyu götürür formülüyle hesaplandı.',
      metricCorrect: 'Doğru',
      metricWrong: 'Yanlış',
      metricBlank: 'Boş',
      metricNet: 'Net',
      metricScore: 'Puan / 100',
      formulaNote: 'Net = Doğru − (Yanlış ÷ 4) · Boş bırakılan sorular netini düşürmez.',
      retryBtn: 'Tekrar Dene',
      downloadBtn: 'Windows için İndir',
      questions: [
        {
          id: 'd1',
          tag: 'Tarih 1',
          stem: 'III. Selim dönemi ıslahatlarından olmayan aşağıdakilerden hangisidir?',
          options: [
            {
              key: 'A',
              text: 'Nizam-ı Cedid Ordusunun kurulması',
              explanation: 'Yanlış: Nizam-ı Cedid, III. Selim döneminin en bilinen askeri ıslahatıdır.',
            },
            {
              key: 'B',
              text: 'Yeniçeri Ocağının kaldırılması',
              explanation: 'Doğru: Yeniçeri Ocağı (Vaka-i Hayriye) 1826 yılında II. Mahmut tarafından kaldırılmıştır.',
            },
            {
              key: 'C',
              text: 'İrad-ı Cedid Hazinesinin oluşturulması',
              explanation: 'Yanlış: Yeni ordunun finansmanı için III. Selim döneminde kurulmuştur.',
            },
            {
              key: 'D',
              text: 'Avrupa başkentlerinde daimi elçilikler açılması',
              explanation: 'Yanlış: İlk daimi elçilik 1793 yılında III. Selim döneminde Londra’da açılmıştır.',
            },
            {
              key: 'E',
              text: 'Matbaa-i Amire’nin kurulması',
              explanation: 'Yanlış: İlk devlet matbaası III. Selim döneminde kurulmuştur.',
            },
          ],
          correct: 'B',
          hint: '1826 yılında yaşanan Vaka-i Hayriye olayı hangi padişah dönemindeydi?',
          generalExplanation:
            'III. Selim Nizam-ı Cedid programı ile ordu, maliye ve diplomasi alanlarında yenilikler yaptı; Yeniçeri Ocağını ise 1826’da II. Mahmut kaldırdı.',
        },
        {
          id: 'd2',
          tag: 'İçerik Yönetim Sistemleri',
          stem: 'DNN platformunda bağlantı noktası türü HTTPS seçildiğinde varsayılan bağlantı noktası aşağıdakilerden hangisidir?',
          options: [
            { key: 'A', text: '80', explanation: 'Yanlış: 80 portu şifresiz HTTP bağlantılarının varsayılan portudur.' },
            { key: 'B', text: '404', explanation: 'Yanlış: 404 bir TCP portu değil, “Sayfa Bulunamadı” HTTP durum kodudur.' },
            { key: 'C', text: '443', explanation: 'Doğru: TLS/SSL ile şifrelenmiş HTTPS trafiğinin standart portu 443’tür.' },
            { key: 'D', text: '500', explanation: 'Yanlış: 500 bir sunucu hatası (Internal Server Error) HTTP kodudur.' },
            { key: 'E', text: '8080', explanation: 'Yanlış: 8080 genellikle yerel geliştirme veya proxy sunucularında kullanılır.' },
          ],
          correct: 'C',
          hint: 'Güvenli web (HTTPS) trafiği için tüm dünyada standart kabul edilen 3 basamaklı TCP portu.',
          generalExplanation:
            'HTTP varsayılan olarak 80 numaralı portu, güvenli HTTPS ise 443 numaralı portu kullanır.',
        },
        {
          id: 'd3',
          tag: 'Web Arayüz Programlama',
          stem: 'CSS’te bir öğeyi hem yatay hem dikey eksende iki boyutlu ızgara yerleşimiyle düzenlemek için kullanılan display değeri aşağıdakilerden hangisidir?',
          options: [
            { key: 'A', text: 'block', explanation: 'Yanlış: Öğeyi satır genişliğince tek sütun blok olarak yerleştirir.' },
            { key: 'B', text: 'inline', explanation: 'Yanlış: Öğeyi satır içi akışa dahil eder, genişlik/yükseklik ızgarası oluşturmaz.' },
            { key: 'C', text: 'flex', explanation: 'Yanlış: Flexbox tek boyutlu (yatay veya dikey) hizalama için tasarlanmıştır.' },
            { key: 'D', text: 'grid', explanation: 'Doğru: CSS Grid aynı anda hem satır hem sütun kontrolü sağlayan iki boyutlu yerleşim sistemidir.' },
            { key: 'E', text: 'contents', explanation: 'Yanlış: Kapsayıcı kutuyu görsel olarak kaldırıp alt öğeleri üst düzeye taşır.' },
          ],
          correct: 'D',
          hint: 'Tek boyutlu Flexbox’ın aksine satır ve sütunlardan oluşan “ızgara” anlamına gelen İngilizce değer.',
          generalExplanation:
            'CSS Grid (display: grid), modern kart ve pano arayüzlerinde satır ve sütunları birlikte yönetmek için kullanılır.',
        },
      ],
    },
    features: {
      eyebrow: 'SINAV HAZIRLIĞI İÇİN TASARLANDI',
      title: 'İhtiyacın olan her araç, tek masaüstü uygulamasında.',
      subtitle:
        'AÖF, KPSS, YKS ve üniversite sınavları için sıfırdan geliştirilen modern özellik seti.',
      cards: {
        pdf: {
          badge: 'Çift Sütun Motoru',
          title: 'Akıllı İki Sütunlu Türkçe PDF Motoru',
          desc: 'Çapraz filigranları, bozuk Türkçe subset fontları, yatay cevap anahtarlarını, A/B kitapçıklarını ve “Bu soru iptal edilmiştir” maddelerini otomatik algılar. Görselli sorular için dahili PDF sayfası görüntüleme ve bölge kırpma aracı içerir.',
          highlights: ['MuPDF + doğrulama & onarım', 'A/B kitapçık ayırma', 'Bölge kırpma (Crop)', 'İptal soru algılama'],
        },
        ai: {
          badge: 'İsteğe Bağlı YZ & Metin',
          title: 'Esnek YZ Desteği + Sıfır-API Metin İçe Aktarıcı',
          desc: 'Gemini, OpenRouter, Groq, OpenAI veya anahtarsız yerel Ollama ile ipucu ve şık açıklaması üret. Hiç API anahtarı kullanmadan dışarıdan kopyaladığın metni tek tıkla testine aktar ve “İpucu mevcut” rozetleriyle takip et.',
          highlights: ['5 YZ Sağlayıcısı', 'Ücretsiz / Ücretli rozetleri', 'Metinden ipucu ekle & düzenle'],
        },
        modes: {
          badge: 'Çalışma & Sınav',
          title: 'Çalışma, Sınav ve Hızlı Kart (Flashcard) Modları',
          desc: 'AÖF, KPSS ve YKS sınav şablonlarıyla süreli deneme yap veya F11 Odak Modu ile dikkatini topla. Optik Soru Haritası (G), sağ tık şık eleme, kişisel soru notları (N) ve Ctrl+K global arama her an elinin altında.',
          highlights: ['AÖF / KPSS / YKS şablonları', 'Odak Modu (F11)', 'Kart Modu (Space / 1-2)', 'Ctrl+K Türkçe arama'],
        },
        folders: {
          badge: 'Dosya Gezgini Gibi',
          title: 'İç İçe Renkli Klasörler & 4 Görünüm Modu',
          desc: '24 özel ikon ve çift renk seçiciyle ders klasörlerini kişiselleştir. Sürükle-bırak, çoklu seçim toplu işlem çubuğu, Kartlar/Kutucuklar/Liste/Ayrıntılar görünümleri ve çoklu açılabilen animasyonlu kenar çubuğu.',
          highlights: ['24 ikon & özel HEX renk', 'Sürükle-bırak düzenleme', 'Çoklu seçim toplu çubuğu'],
        },
        analytics: {
          badge: 'Canlı Analitik',
          title: 'Animasyonlu İstatistikler & Hata Defteri',
          desc: 'Hedef puan referans çizgili Puan Eğrisi, Doğru/Yanlış/Boş halka grafiği, En Güçlü & Odaklanılacak Ders kartları, 16 haftalık Çalışma Takvimi ve otomatik biriken Hata Defteri ile gelişimini takip et.',
          highlights: ['Puan eğrisi & hedef çizgisi', '16 haftalık çalışma takvimi', 'Otomatik Hata Defteri'],
        },
        extras: {
          badge: 'Ses, Güncelleme & Paylaşım',
          title: 'Çevrimdışı Sesli Okuma, Ses Efektleri & .testpack',
          desc: 'Soruları ve şıkları çevrimdışı sesli okut (R), yumuşak Web Audio ses efektleriyle akıcı çalış. Hazırladığın ders klasörlerini tek tıkla .testpack olarak arkadaşlarınla paylaş — hesap yok, gömülü API anahtarı yok.',
          highlights: ['Çevrimdışı TTS (R)', 'GitHub otomatik güncelleme', '.testpack tek tık paylaşım'],
        },
      },
      svgTargetLabel: 'Hedef: 70',
      svgTrendLabel: 'Son 12 deneme',
    },
    gallery: {
      eyebrow: 'UYGULAMA EKRANLARI',
      title: 'Koyu ve açık modda göz yormayan sade arayüz.',
      subtitle: 'Sekmeler arasında geçiş yap, büyütmek için görsele tıkla.',
      zoomHint: 'Büyütmek için tıkla',
      closeLightbox: 'Kapat (Esc)',
      tabs: [
        {
          id: 'dashboard',
          label: 'Ana Sayfa',
          title: 'Renkli Klasörler, Hedef Çubuğu ve Hızlı Filtreler',
          caption: 'Sınav geri sayımı, günlük soru hedefi, klasör ilerleme çubukları, çoklu açılabilen kenar çubuğu ve "İpucu mevcut" rozetleri.',
          file: 'dashboard.png',
        },
        {
          id: 'quiz',
          label: 'Soru Çözme',
          title: 'Odaklanılmış Soru Ekranı & Anında Geri Bildirim',
          caption: 'A–E klavye kısayolları, sağ tık şık eleme, sesli okuma (TTS), kişisel notlar, ipucu ve şık bazlı açıklamalar.',
          file: 'quiz.png',
        },
        {
          id: 'import',
          label: 'PDF İçe Aktar',
          title: 'Çift Sütun Önizleme, Doğrulama & Bölge Kırpma',
          caption: 'A/B kitapçık seçimi, otomatik hata doğrulama filtresi, kaynak PDF sayfası önizleme ve görsel kırpma.',
          file: 'import.png',
        },
        {
          id: 'statistics',
          label: 'İstatistikler',
          title: 'Animasyonlu Puan Eğrisi, Halka Grafik & Çalışma Takvimi',
          caption: 'Ders ve tarih filtresi, hedef puan çizgisi, güçlü/zayıf ders içgörüleri ve 16 haftalık çalışma takvimi.',
          file: 'statistics.png',
        },
        {
          id: 'settings',
          label: 'Ayarlar',
          title: 'Tema, Dil, Ses/TTS, Akıllı YZ ve Otomatik Güncellemeler',
          caption: 'Koyu/Açık tema, TR/EN dil, 5 YZ sağlayıcısı, sınav şablonları, tam yedekleme (.testpack) ve GitHub Releases güncellemeleri.',
          file: 'settings.png',
        },
      ],
    },
    download: {
      eyebrow: 'HEMEN BAŞLA',
      title: 'Windows için ücretsiz indir.',
      subtitle: 'Kurulum saniyeler sürer. Hesap gerekmez, internet olmadan da tam güç çalışır.',
      recommended: 'Önerilen · Otomatik Güncellemeli',
      noInstall: 'Kurulumsuz · Taşınabilir',
      setupTitle: 'Windows Setup (.exe)',
      setupDesc: 'Masaüstü kısayolu oluşturur ve yeni sürümler çıktığında uygulama içinden tek tıkla güncellenir.',
      setupBullets: [
        'Otomatik GitHub güncelleme desteği',
        'Masaüstü ve Başlat Menüsü kısayolu',
        'Windows 10 / 11 (64-bit)',
      ],
      setupBtn: 'Setup İndir',
      portableTitle: 'Portable Sürüm (.exe)',
      portableDesc: 'Kurulum yapmadan USB bellekten veya herhangi bir klasörden doğrudan çalıştır.',
      portableBullets: [
        'Kurulum veya yönetici izni gerekmez',
        'Tek çalıştırılabilir dosya',
        'Yeni sürüm bildirim desteği',
      ],
      portableBtn: 'Portable İndir',
      allReleases: 'Tüm sürümleri GitHub Releases’ta gör',
      smartScreenTitle: 'Windows “Bilgisayarınızı korudu” uyarısı görürsen endişelenme',
      smartScreenDesc:
        'Test tamamen ücretsiz ve bağımsız bir açık kaynak projedir; ücretli kurumsal dijital imza sertifikası bulunmadığı için Windows SmartScreen ilk açılışta bu uyarıyı gösterebilir. 2 adımda güvenle açabilirsin:',
      smartScreenWindowTitle: 'Windows bilgisayarınızı korudu',
      smartScreenBody:
        'Microsoft Defender SmartScreen tanınmayan bir uygulamanın başlamasını engelledi. Bu uygulamayı çalıştırmak bilgisayarınızı risk altına sokabilir.',
      smartScreenAppLine: 'Uygulama: Test Setup 1.8.0.exe',
      smartScreenPubLine: 'Yayımcı: Bilinmeyen yayımcı',
      smartScreenMoreInfo: 'Ek bilgi',
      smartScreenRunAnyway: 'Yine de çalıştır',
      smartScreenDontRun: 'Çalıştırma',
      smartScreenStep1: '① “Ek bilgi” bağlantısına tıkla',
      smartScreenStep2: '② Altta beliren “Yine de çalıştır” düğmesine bas',
      privacyBanner:
        '%100 Açık Kaynak · Sıfır telemetri · Verilerin yalnızca kendi bilgisayarında saklanır · Kurulum paketinde hiçbir API anahtarı bulunmaz.',
    },
    changelog: {
      eyebrow: 'SÜRÜM NOTLARI',
      title: 'Neler yeni?',
      subtitle: 'En son sürümlerde eklenen özellikler, hata düzeltmeleri ve iyileştirmeler.',
      latestBadge: 'En Yeni',
      viewRelease: 'GitHub’da gör',
      allReleases: 'Tüm sürüm notlarını GitHub’da gör',
      noNotes: 'Sürüm ayrıntıları için GitHub sayfasını ziyaret edin.',
      fallbackBullets: [
        'Derslerim sayfası, dönemlik DNO/GNO grafikleri ve klasör içi Vize/Final not hesaplayıcı.',
        'Uygulama içi Portal Tarayıcı (eKampüs / AOSDESTEK PDF yakalama) ve akıllı toplu PDF yönlendirme.',
        'PDF altı çizili kelime (<u>) algılama, güvenli zengin metin ve geliştirilmiş Türkçe karakter onarımı.',
        'Yarım kalan testten devam etme, soru yazı boyutu (A-/A+), Emin Değilim (M) işareti ve paylaşılabilir PNG sonuç kartı.',
        'Otomatik dönen yerel yedekler, .testpack çift tıklama açma ve ? klavye kısayolları rehberi.',
      ],
    },
    faq: {
      eyebrow: 'SIKÇA SORULAN SORULAR',
      title: 'Aklındaki soruların net yanıtları.',
      subtitle: 'Kurulum, gizlilik ve özellikler hakkında en çok sorulanlar.',
      items: [
        {
          q: 'Test uygulaması tamamen ücretsiz ve reklamsız mı?',
          a: 'Evet. Test %100 ücretsiz, reklamsız ve açık kaynaklı bir masaüstü uygulamasıdır. Hiçbir özellik ücretli duvar arkasında değildir ve hesap oluşturman gerekmez.',
        },
        {
          q: 'Kurarken neden Windows “Bilgisayarınızı korudu” (SmartScreen) uyarısı çıkıyor?',
          a: 'Bağımsız açık kaynak Windows uygulamaları yıllık yüzlerce dolarlık EV kod imzalama sertifikası olmadan yayınlandığında Microsoft SmartScreen ilk çalıştırmada uyarı gösterir. “Ek bilgi → Yine de çalıştır” adımıyla güvenle açabilir, istersen tüm kaynak kodunu GitHub üzerinden inceleyebilirsin.',
        },
        {
          q: 'Uygulamayı kullanmak için yapay zekâ API anahtarı şart mı?',
          a: 'Hayır! Yerel MuPDF motoru tamamen çevrimdışı çalışır ve çift sütunlu Türkçe sınav PDF’lerini anahtarsız okuyabilir. İpucu ve açıklamaları da dilersen API anahtarı olmadan “Metinden ipucu ekle” özelliğiyle saniyeler içinde ekleyebilirsin. Akıllı YZ tamamen isteğe bağlıdır (ücretsiz Gemini, OpenRouter, Groq veya yerel Ollama destekler).',
        },
        {
          q: 'Kişisel verilerim, testlerim ve API anahtarlarım güvende mi?',
          a: 'Tüm klasörlerin, testlerin, notların ve istatistiklerin yalnızca kendi bilgisayarındaki yerel JSON dosyasında saklanır. Girdiğin API anahtarları Windows işletim sistemi şifrelemesi (safeStorage) ile şifrelenir ve hiçbir .testpack dışa aktarımına veya kurulum paketine asla dahil edilmez.',
        },
        {
          q: 'Otomatik güncelleme nasıl çalışıyor?',
          a: 'Uygulama açılışta GitHub Releases üzerinden yeni sürümü kontrol eder. Yeni bir sürüm bulunduğunda alt kısımda bildirim gösterir ve “Siteden İndir” düğmesiyle doğrudan bu sayfadaki en güncel Setup veya Portable sürümüne yönlendirir.',
        },
        {
          q: 'Hangi işletim sistemlerini destekliyor?',
          a: 'Şu anda Windows 10 ve Windows 11 (64-bit) için Setup ve Portable sürümleri sunulmaktadır. Mobil / PWA desteği ilerleyen sürümler için planlanmaktadır.',
        },
      ],
    },
    ctaFooter: {
      title: 'Sınavlara daha akıllı hazırlanmaya hazır mısın?',
      subtitle: 'PDF’ini sürükle bırak, 4Y = 1D netini gör ve eksiklerini Hata Defteri ile kapat.',
      btnSetup: 'Windows için Ücretsiz İndir',
      btnGithub: "GitHub'da Yıldızla",
      links: {
        github: 'GitHub',
        changelog: 'Yenilikler',
        releases: 'Sürümler (Releases)',
        issues: 'Hata Bildir / Öneri',
        license: 'MIT Lisansı',
      },
      madeBy: 'Onur Karahan tarafından geliştirildi · MIT Lisansı',
    },
  },
  en: {
    nav: {
      features: 'Features',
      demo: 'Live Demo',
      gallery: 'Screenshots',
      download: 'Download',
      changelog: 'Changelog',
      faq: 'FAQ',
      cta: 'Download',
      github: 'GitHub',
      switchTheme: 'Toggle theme',
      switchLang: 'Switch language',
    },
    hero: {
      badgeSuffix: 'Open Source · 100% Free',
      downloadsLabel: 'downloads',
      titleLine1: 'Turn exam PDFs into',
      titleHighlight: 'interactive quizzes in seconds.',
      subtitle:
        'A fast, offline-first, ad-free Windows desktop app built for university & competitive exam prep. Handles two-column Turkish PDFs, hints, per-option explanations, flashcards, and customizable 4W = 1C scoring.',
      ctaSetup: 'Download for Windows (Setup)',
      ctaSetupSub: 'Installer with automatic updates',
      ctaPortable: 'Download Portable (.exe)',
      ctaPortableSub: 'No installation required',
      viewGithub: 'Explore on GitHub',
      pills: {
        pdf: 'PDF → Test',
        scoring: '4W = 1C',
        hints: 'Hints ready',
        pack: '.testpack',
        offline: 'Offline',
      },
      windowCaption: 'Test v1.8.0 — Home Dashboard (Dark Mode)',
    },
    transform: {
      eyebrow: 'SMART PDF-TO-QUIZ ENGINE',
      title: 'From cluttered exam PDFs to crisp interactive cards.',
      subtitle:
        'Scroll down to watch a messy two-column past exam PDF with diagonal watermarks and horizontal answer keys transform into a clean interactive Test card.',
      pdfHeader: '2023 FALL FINAL EXAM - A',
      pdfWatermark: 'Sample Exam Watermark',
      pdfKeyTitle: 'Booklet A Answer Key',
      quizBadge: '1 / 20 · Study Mode',
      quizCorrect: 'Correct!',
      quizHintLabel: 'Hint',
      quizHintText: 'Think of the English word for add-on modules.',
      quizQuestion:
        'In CraftCMS, which directory stores the plugin files used to extend system functionality?',
      quizOptions: ['Templates', 'Storage', 'Plugins', 'Backups'],
      quizExpl: 'Correct: CraftCMS extension modules live inside the Plugins directory.',
      steps: [
        {
          num: '01',
          title: 'Two-column & watermark stripping',
          desc: 'Coordinate-aware MuPDF extraction removes rotated watermarks, repeating headers/footers, and fixes subset Turkish font encoding.',
        },
        {
          num: '02',
          title: 'Horizontal answer-key alignment',
          desc: 'Automatically splits A/B booklets and maps horizontal answer-key tables by X-coordinate without column drift.',
        },
        {
          num: '03',
          title: 'Hints & per-option explanations',
          desc: 'Enrich every option with Optional Smart AI or paste structured hints from plain text with zero API keys.',
        },
      ],
    },
    demo: {
      eyebrow: 'LIVE INTERACTIVE DEMO',
      title: 'Try it right here before downloading.',
      subtitle:
        'Experience the exact desktop quiz flow inside your browser. Select answers, reveal hints, cross out distractors, and get your real 4W = 1C score.',
      tipRightClick: 'Tip: Right-click any option to cross it out!',
      hintBtn: 'Hint',
      explainBtn: 'Explain',
      nextBtn: 'Next',
      finishBtn: 'Finish Test',
      correctBadge: 'Correct!',
      wrongBadge: 'Wrong',
      hintTitle: 'Hint',
      explanationTitle: 'General Explanation',
      eliminatedTag: 'Crossed out',
      resultTitle: 'Mini Quiz Summary',
      resultSubtitle: 'Calculated using the real 4 wrong cancels 1 correct formula.',
      metricCorrect: 'Correct',
      metricWrong: 'Wrong',
      metricBlank: 'Blank',
      metricNet: 'Net',
      metricScore: 'Score / 100',
      formulaNote: 'Net = Correct − (Wrong ÷ 4) · Skipped questions never reduce your score.',
      retryBtn: 'Try Again',
      downloadBtn: 'Download for Windows',
      questions: [
        {
          id: 'd1',
          tag: 'History',
          stem: 'Which of the following was NOT part of Sultan Selim III’s reform era?',
          options: [
            {
              key: 'A',
              text: 'Establishing the Nizam-ı Cedid army',
              explanation: 'Wrong: Nizam-ı Cedid was the signature military reform of Selim III.',
            },
            {
              key: 'B',
              text: 'Abolishing the Janissary Corps',
              explanation: 'Correct: The Janissary Corps was abolished in 1826 under Mahmud II (the Auspicious Incident).',
            },
            {
              key: 'C',
              text: 'Creating the İrad-ı Cedid treasury',
              explanation: 'Wrong: This treasury was created by Selim III to fund the new army.',
            },
            {
              key: 'D',
              text: 'Opening permanent embassies in Europe',
              explanation: 'Wrong: The first permanent embassy opened in London in 1793 under Selim III.',
            },
            {
              key: 'E',
              text: 'Founding the Imperial Printing Press (Matbaa-i Amire)',
              explanation: 'Wrong: The state printing press was established during Selim III’s reign.',
            },
          ],
          correct: 'B',
          hint: 'Which sultan abolished the Janissaries in 1826?',
          generalExplanation:
            'Selim III launched the Nizam-ı Cedid reforms in military, finance, and diplomacy, whereas Mahmud II abolished the Janissary Corps in 1826.',
        },
        {
          id: 'd2',
          tag: 'Web Networking',
          stem: 'What is the standard default TCP port used for encrypted HTTPS traffic?',
          options: [
            { key: 'A', text: '80', explanation: 'Wrong: Port 80 is the default port for unencrypted HTTP.' },
            { key: 'B', text: '404', explanation: 'Wrong: 404 is an HTTP “Not Found” status code, not a port.' },
            { key: 'C', text: '443', explanation: 'Correct: Port 443 is the global standard for TLS/SSL-encrypted HTTPS traffic.' },
            { key: 'D', text: '500', explanation: 'Wrong: 500 is an HTTP Internal Server Error status code.' },
            { key: 'E', text: '8080', explanation: 'Wrong: 8080 is commonly used as an alternate development or proxy port.' },
          ],
          correct: 'C',
          hint: 'It is a well-known 3-digit port used by secure TLS web servers worldwide.',
          generalExplanation:
            'Plain HTTP defaults to port 80, while encrypted HTTPS defaults to TCP port 443.',
        },
        {
          id: 'd3',
          tag: 'Frontend CSS',
          stem: 'Which CSS display value provides a true two-dimensional layout system for controlling rows and columns together?',
          options: [
            { key: 'A', text: 'block', explanation: 'Wrong: Stacks elements vertically as single full-width blocks.' },
            { key: 'B', text: 'inline', explanation: 'Wrong: Flows elements inline with text without grid tracks.' },
            { key: 'C', text: 'flex', explanation: 'Wrong: Flexbox is primarily one-dimensional (either a row or a column).' },
            { key: 'D', text: 'grid', explanation: 'Correct: CSS Grid controls both rows and columns simultaneously in 2D.' },
            { key: 'E', text: 'contents', explanation: 'Wrong: Makes the container box disappear visually while keeping children.' },
          ],
          correct: 'D',
          hint: 'Unlike one-dimensional Flexbox, its name literally means a 2D matrix of tracks.',
          generalExplanation:
            'CSS Grid (display: grid) is built specifically for two-dimensional layouts such as bento dashboards and card grids.',
        },
      ],
    },
    features: {
      eyebrow: 'BUILT FOR SERIOUS STUDYING',
      title: 'Every exam-prep tool in one clean desktop app.',
      subtitle:
        'Designed from the ground up for multi-column exam PDFs, instant feedback, and long-term retention.',
      cards: {
        pdf: {
          badge: 'Two-Column Engine',
          title: 'Smart Two-Column PDF Engine',
          desc: 'Strips diagonal watermarks, decodes custom subset fonts, maps horizontal answer-key tables, splits A/B booklets, auto-detects cancelled questions, and includes interactive PDF page preview & region crop for diagrams.',
          highlights: ['MuPDF + auto-verify & repair', 'A/B booklet splitting', 'Interactive region crop', 'Cancelled Q handling'],
        },
        ai: {
          badge: 'Optional AI & Text',
          title: 'Multi-Provider AI + Zero-API Text Importer',
          desc: 'Generate hints & explanations with Gemini, OpenRouter, Groq, OpenAI, or keyless local Ollama—or paste structured hint text manually with zero API keys and track coverage with “Hints ready” badges.',
          highlights: ['5 AI providers', 'Clear Free / Paid badges', 'Manual bulk text importer'],
        },
        modes: {
          badge: 'Study & Exam',
          title: 'Study, Exam & Flashcard Review Modes',
          desc: 'Use AÖF, KPSS, and YKS presets, immerse in Focus Mode (F11), jump anywhere with the Optical Question Map (G), right-click to cross out options, jot personal notes (N), and search every question with Ctrl+K.',
          highlights: ['AÖF / KPSS / YKS presets', 'Focus Mode (F11)', 'Flashcards (Space / 1-2)', 'Ctrl+K full-text search'],
        },
        folders: {
          badge: 'Explorer Organization',
          title: 'Nested Colored Folders & 4 View Modes',
          desc: 'Customize folders with 24 crisp icons and independent icon colors. Organize effortlessly with drag-and-drop, multi-select bulk actions, Cards/Tiles/List/Details views, and a resizable multi-open animated sidebar.',
          highlights: ['24 icons & custom HEX', 'Drag-and-drop sorting', 'Multi-select bulk bar'],
        },
        analytics: {
          badge: 'Live Analytics',
          title: 'Animated Statistics & Mistake Bank',
          desc: 'Watch your Score Trend with a custom Target Score line, Answer Breakdown donut, Strongest & Needs Attention cards, 16-week Study Activity Heatmap, Starred questions, and an automatic Mistake Bank.',
          highlights: ['Animated trend & target line', '16-week activity heatmap', 'Automatic Mistake Bank'],
        },
        extras: {
          badge: 'Audio, Updates & Sharing',
          title: 'Offline TTS, Sound Effects & .testpack Sharing',
          desc: 'Listen to questions and options read aloud offline (R), enjoy subtle Web Audio feedback, stay current with GitHub auto-updates, and share whole folders as single .testpack files with zero accounts or leaked keys.',
          highlights: ['Offline TTS (R)', 'GitHub auto-updates', 'One-click .testpack export'],
        },
      },
      svgTargetLabel: 'Target: 70',
      svgTrendLabel: 'Last 12 attempts',
    },
    gallery: {
      eyebrow: 'APP SCREENSHOTS',
      title: 'Minimalist Dark & Light UI built for long sessions.',
      subtitle: 'Switch tabs to preview each workspace; click any screenshot to open fullscreen.',
      zoomHint: 'Click to zoom',
      closeLightbox: 'Close (Esc)',
      tabs: [
        {
          id: 'dashboard',
          label: 'Home',
          title: 'Colored Folders, Goal Strip & Quick Filters',
          caption: 'Exam countdown, daily question goal, recursive folder progress bars, multi-open sidebar, and “Hints ready” badges.',
          file: 'dashboard.png',
        },
        {
          id: 'quiz',
          label: 'Quiz Screen',
          title: 'Focused Quiz Workspace & Instant Feedback',
          caption: 'A–E keyboard shortcuts, right-click option elimination, offline TTS, personal notes, hints, and per-option explanations.',
          file: 'quiz.png',
        },
        {
          id: 'import',
          label: 'PDF Import',
          title: 'Two-Column Review, Auto-Verify & Region Crop',
          caption: 'A/B booklet switcher, issue-filter verification bar, source PDF preview, and interactive image cropper.',
          file: 'import.png',
        },
        {
          id: 'statistics',
          label: 'Statistics',
          title: 'Animated Score Trend, Donut & Activity Heatmap',
          caption: 'Subject and date-range filters, target score reference line, strongest/weakest insights, and 16-week activity grid.',
          file: 'statistics.png',
        },
        {
          id: 'settings',
          label: 'Settings',
          title: 'Themes, Languages, TTS, Smart AI & Auto-Updates',
          caption: 'Dark/Light mode, TR/EN toggle, 5 AI providers, exam presets, full .testpack backup, and GitHub Releases updater.',
          file: 'settings.png',
        },
      ],
    },
    download: {
      eyebrow: 'GET STARTED',
      title: 'Download Test free for Windows.',
      subtitle: 'Installs in seconds. No sign-up, no subscription, works 100% offline.',
      recommended: 'Recommended · Auto-Updates',
      noInstall: 'No Install · Portable',
      setupTitle: 'Windows Setup (.exe)',
      setupDesc: 'Creates desktop & Start Menu shortcuts and updates automatically from GitHub Releases.',
      setupBullets: [
        'Built-in GitHub auto-update support',
        'Desktop & Start Menu shortcuts',
        'Windows 10 / 11 (64-bit)',
      ],
      setupBtn: 'Download Setup',
      portableTitle: 'Portable Build (.exe)',
      portableDesc: 'Run directly from any folder or USB drive with zero installation.',
      portableBullets: [
        'No installer or admin rights needed',
        'Single standalone executable',
        'Notifies when new releases arrive',
      ],
      portableBtn: 'Download Portable',
      allReleases: 'Browse all versions on GitHub Releases',
      smartScreenTitle: 'Seeing “Windows protected your PC” on first launch?',
      smartScreenDesc:
        'Test is a free, independent open-source project without a paid commercial code-signing certificate, so Windows SmartScreen may show a warning on first run. Open it safely in 2 clicks:',
      smartScreenWindowTitle: 'Windows protected your PC',
      smartScreenBody:
        'Microsoft Defender SmartScreen prevented an unrecognized app from starting. Running this app might put your PC at risk.',
      smartScreenAppLine: 'App: Test Setup 1.8.0.exe',
      smartScreenPubLine: 'Publisher: Unknown publisher',
      smartScreenMoreInfo: 'More info',
      smartScreenRunAnyway: 'Run anyway',
      smartScreenDontRun: "Don't run",
      smartScreenStep1: '① Click the “More info” link',
      smartScreenStep2: '② Click the “Run anyway” button that appears below',
      privacyBanner:
        '100% Open Source · Zero telemetry · All study data stays locally on your PC · Zero bundled API keys in any build.',
    },
    changelog: {
      eyebrow: 'RELEASE NOTES',
      title: "What's new?",
      subtitle: 'Recent features, parsing upgrades, and quality-of-life improvements.',
      latestBadge: 'Latest',
      viewRelease: 'View on GitHub',
      allReleases: 'View all releases on GitHub',
      noNotes: 'See the GitHub Release page for full details.',
      fallbackBullets: [
        'Dedicated Courses page with animated Term/Cumulative GPA charts, program templates & in-folder grade calculator.',
        'In-App Portal Browser PDF capture and Smart Batch PDF Auto-Router for multi-file drops.',
        'MuPDF vector underline preservation (<u>), safe rich text, and upgraded Turkish character encoding repair.',
        'Auto-save & resume unfinished tests, A-/A+ question font size, Unsure flag (M), and shareable PNG Result Card.',
        'Rotating local auto-backups, Windows .testpack file association, and ? Keyboard Shortcuts guide.',
      ],
    },
    faq: {
      eyebrow: 'FREQUENTLY ASKED QUESTIONS',
      title: 'Everything you might want to know.',
      subtitle: 'Quick answers about installation, privacy, AI modes, and updates.',
      items: [
        {
          q: 'Is Test completely free and ad-free?',
          a: 'Yes. Test is 100% free, open-source, and has zero ads, zero paywalls, and zero account requirements.',
        },
        {
          q: 'Why does Windows show “Windows protected your PC” (SmartScreen)?',
          a: 'Independent open-source desktop apps without expensive commercial code-signing certificates trigger Windows SmartScreen until enough users install them. Click “More info → Run anyway” to launch, or inspect/build the full source code directly from GitHub.',
        },
        {
          q: 'Do I need an AI API key to use the app?',
          a: 'No! The built-in MuPDF parser works 100% offline and handles two-column Turkish exam PDFs without any API key. You can also import hints and explanations from plain text with zero AI. Smart AI mode is purely optional and supports free tiers like Gemini, OpenRouter, Groq, or local Ollama.',
        },
        {
          q: 'Are my tests, notes, and API keys private?',
          a: 'Yes. Everything is stored locally on your machine. Any optional API keys you enter are encrypted via Windows safeStorage and are strictly excluded from .testpack exports and packaged builds.',
        },
        {
          q: 'How do updates work?',
          a: 'Both Setup and Portable builds check GitHub Releases on launch and show a subtle banner whenever a new version is available, linking directly back to this website so you can grab the latest installer or portable build.',
        },
        {
          q: 'Which operating systems are supported?',
          a: 'Windows 10 and Windows 11 (64-bit) are supported via both Setup and Portable executables. Mobile / PWA support is planned for the future.',
        },
      ],
    },
    ctaFooter: {
      title: 'Ready to study smarter for your next exam?',
      subtitle: 'Drop in your past exam PDF, track your real 4W = 1C net score, and master every mistake.',
      btnSetup: 'Download Free for Windows',
      btnGithub: 'Star on GitHub',
      links: {
        github: 'GitHub',
        changelog: 'Changelog',
        releases: 'Releases',
        issues: 'Report Issue',
        license: 'MIT License',
      },
      madeBy: 'Built by Onur Karahan · MIT License',
    },
  },
};
