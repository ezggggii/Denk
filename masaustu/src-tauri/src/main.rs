// Denk masaüstü kabuğu (Tauri 2).
//
// Görevi: pencereyi açmak, iş kuralları motorunu (src/arayuz/motor.ts) yan süreç olarak çalıştırmak ve veritabanı
// anahtarını bilgisayarın güvenli kasasında tutmak. Hesap, kayıt, vergi mantığı burada yazılmaz; hepsi motorda ve testli.
//
// Akış (her satır bir JSON, yalnız bu iki süreç arasındaki özel kanaldan):
//   kabuk → motor  {"anahtar": "<hex>" | null}   kasadaki veritabanı anahtarı (Windows Kimlik Bilgisi Yöneticisi,
//                                                 macOS Anahtar Zinciri, Linux Secret Service)
//   motor → kabuk  {"anahtarKaydet": "<hex>"}    yeni ya da kurtarma anahtarıyla açılmış anahtar: kasaya yaz
//   kabuk → motor  {"anahtarKaydedildi": bool}
//   motor → kabuk  {"port", "belirtec"}          pencere bu bilgiyi `motor_bilgisi` komutuyla alır
//   motor → kabuk  {"sirIstek": {"no", "islem": "oku"|"yaz", "ad", "deger"?}}   bulut cihaz sırları (jeton, cihaz anahtarı)
//   kabuk → motor  {"sirYanit": {"no", "deger"?, "tamam"?}}
//   motor → kabuk  {"muhurIstek": {"no", "islem": "listele"|"imzala", "kitaplik"?, "yuva"?, "sertifika"?, "pin"?, "veri"?}}
//   kabuk → motor  {"muhurYanit": {"no", "kartlar"? | "imza"? | "hata"?}}   mali mühür kartı (PKCS#11, masaustu/muhur);
//                                                 veri, imza ve sertifikalar onaltılık; PIN saklanmaz
// Motor beklenmedik biçimde kapanırsa (çökme) kabuk onu yeniden başlatır (motor_bitti); pencere yeni port ve belirteci
// motor_bilgisi'nden alıp yeniden giriş ister. İki dakikada üçten çok çökerse durur ve pencereye hata bildirir.
// Anahtar diske düz yazılmaz, komut satırında ya da ortam değişkeninde taşınmaz. Pencere kapanınca motorun girdisi
// kapatılır; motor veritabanını düzgünce kapatıp çıkar.
//
// Dağıtım: motor `node scripts/paketle.ts` ile Node gerektirmeyen tek dosyaya çevrilir; Tauri onu "externalBin" olarak
// uygulamanın yanına, şifreli SQLite eklentisini (denk-sqlite.node) kaynak dosyası olarak koyar.
// Güncelleme: derlemede DENK_GUNCELLEME_ANAHTARI (minisign açık anahtarı) ve DENK_GUNCELLEME_ADRESI (latest.json adresi)
// verildiyse program yeni sürümü denetler; kullanıcı onaylayınca imzası doğrulanmış paketi indirir, motoru düzgünce kapatır,
// kurar ve yeniden açılır. Veritabanı uygulama veri klasöründe olduğu için güncellemeden etkilenmez. Anahtar ya da adres
// verilmeden derlenen sürüm güncelleme denetlemez (geliştirme ve deneme derlemeleri).
// Geliştirme: yanında paket yoksa motor `node scripts/motor.ts` ile çalışır (DENK_NODE ile başka bir node, DENK_KOK
// ile başka bir proje klasörü verilebilir).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{Emitter, Manager};

#[derive(Clone, Serialize, Deserialize)]
struct MotorBilgisi {
    port: u16,
    belirtec: String,
    /// Motor beklenmedik biçimde kapanıp yeniden başlatılamadıysa açıklama (pencere kullanıcıya gösterir).
    #[serde(skip_serializing_if = "Option::is_none")]
    hata: Option<String>,
}

/// Motoru yeniden başlatmak için gereken ayarlar.
#[derive(Clone)]
struct MotorAyari {
    veri: PathBuf,
    eklenti: Option<PathBuf>,
    okuyucu: Option<PathBuf>,
}

struct Motor {
    bilgi: Mutex<MotorBilgisi>,
    surec: Mutex<Option<Child>>,
    girdi: Mutex<Arc<Mutex<Option<ChildStdin>>>>,
    ayar: MotorAyari,
    /// Program kapanırken ya da güncellenirken motor bilerek durdurulur; o zaman yeniden başlatılmaz.
    kapaniyor: AtomicBool,
    /// Son çöküş zamanları: kısa sürede çok çökerse yeniden başlatmak bırakılır (bozuk veritabanı döngüye sokmasın).
    cokusler: Mutex<Vec<Instant>>,
}

#[tauri::command]
fn motor_bilgisi(motor: tauri::State<'_, Motor>) -> MotorBilgisi {
    motor.bilgi.lock().expect("bilgi kilidi").clone()
}

const COKUS_PENCERESI: Duration = Duration::from_secs(120);
const EN_COK_COKUS: usize = 3;

/// Motorun çıktısı beklenmedik biçimde kapandı (çöktü): kısa bir beklemeyle yeniden başlatılır. Veritabanı her işlemde
/// diske yazıldığından (SQLite işlemleri) kayıp olmaz; yarım işlem geri alınır. Pencere yeni port ve belirteci
/// motor_bilgisi'nden alır ve oturumu yeniden açtırır. İki dakikada üçten çok çökerse yeniden başlatılmaz, hata gösterilir.
fn motor_bitti(app: tauri::AppHandle) {
    let Some(motor) = app.try_state::<Motor>() else {
        return;
    };
    if motor.kapaniyor.load(Ordering::SeqCst) {
        return;
    }
    let durum = motor
        .surec
        .lock()
        .expect("motor kilidi")
        .take()
        .and_then(|mut s| s.wait().ok());
    eprintln!("Motor beklenmedik biçimde kapandı ({durum:?}); yeniden başlatılıyor");
    let simdi = Instant::now();
    let sayi = {
        let mut c = motor.cokusler.lock().expect("çöküş kilidi");
        c.retain(|t| simdi.duration_since(*t) < COKUS_PENCERESI);
        c.push(simdi);
        c.len()
    };
    if sayi > EN_COK_COKUS {
        motor.bilgi.lock().expect("bilgi kilidi").hata = Some(
            "Program motoru art arda kapandı ve yeniden başlatılmadı. Programı kapatıp açın; sorun sürerse destek isteyin.".into(),
        );
        return;
    }
    std::thread::sleep(Duration::from_millis(500 * sayi as u64));
    if motor.kapaniyor.load(Ordering::SeqCst) {
        return;
    }
    let a = motor.ayar.clone();
    let h = app.clone();
    match motoru_baslat(&a.veri, a.eklenti, a.okuyucu, move || motor_bitti(h)) {
        Ok((surec, girdi, bilgi)) => {
            *motor.surec.lock().expect("motor kilidi") = Some(surec);
            *motor.girdi.lock().expect("girdi kilidi") = girdi;
            *motor.bilgi.lock().expect("bilgi kilidi") = bilgi;
        }
        Err(e) => {
            motor.bilgi.lock().expect("bilgi kilidi").hata =
                Some(format!("Program motoru yeniden başlatılamadı: {e}"));
        }
    }
}

/// Kasadaki kayıt: veritabanı dosyasına göre ayrı (aynı bilgisayarda birden çok firma dosyası olabilir).
fn kasa(veri: &Path) -> Option<keyring::Entry> {
    keyring::Entry::new("Denk", &format!("veritabani:{}", veri.display())).ok()
}

fn kasadan_oku(veri: &Path) -> Option<String> {
    let a = kasa(veri)?.get_password().ok()?;
    (a.len() == 64 && a.chars().all(|c| c.is_ascii_hexdigit())).then_some(a)
}

fn kasaya_yaz(veri: &Path, anahtar: &str) -> bool {
    kasa(veri)
        .map(|k| k.set_password(anahtar).is_ok())
        .unwrap_or(false)
}

/// Bulut cihaz sırları: veritabanı dosyasına ve sırrın adına göre ayrı kayıt. Ad yalnız harf, rakam ve tire olabilir.
fn sir_kasasi(veri: &Path, ad: &str) -> Option<keyring::Entry> {
    if ad.is_empty() || ad.len() > 64 || !ad.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
    {
        return None;
    }
    keyring::Entry::new("Denk", &format!("{ad}:{}", veri.display())).ok()
}

fn sir_istegi(v: &Value, veri: &Path) -> Value {
    let no = v.get("no").cloned().unwrap_or(Value::Null);
    let ad = v.get("ad").and_then(Value::as_str).unwrap_or("");
    match v.get("islem").and_then(Value::as_str) {
        Some("oku") => {
            let deger = sir_kasasi(veri, ad).and_then(|k| k.get_password().ok());
            json!({ "sirYanit": { "no": no, "deger": deger } })
        }
        Some("yaz") => {
            let tamam = match (sir_kasasi(veri, ad), v.get("deger").and_then(Value::as_str)) {
                (Some(k), Some(d)) => k.set_password(d).is_ok(),
                _ => false,
            };
            json!({ "sirYanit": { "no": no, "tamam": tamam } })
        }
        _ => json!({ "sirYanit": { "no": no, "tamam": false } }),
    }
}

fn onaltilik(b: &[u8]) -> String {
    b.iter().map(|c| format!("{c:02x}")).collect()
}
fn onaltiliktan(s: &str) -> Option<Vec<u8>> {
    if s.len() % 2 != 0 {
        return None;
    }
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(s.get(i..i + 2)?, 16).ok())
        .collect()
}

/// Kullanıcının seçtiği PKCS#11 kitaplığı kabuk sürecine yüklenir (kodu burada çalışır). Bu yüzden yalnız bu
/// bilgisayardaki, tam yolu verilmiş, işletim sisteminin kitaplık uzantısını taşıyan bir dosya kabul edilir; ağ paylaşımı
/// (\\sunucu\...) ve göreli yol reddedilir.
fn kitaplik_uygun(k: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(k);
    if denk_muhur::bilinen_kitapliklar().iter().any(|b| b == &p) {
        return Ok(p);
    }
    let uzanti = if cfg!(windows) {
        "dll"
    } else if cfg!(target_os = "macos") {
        "dylib"
    } else {
        "so"
    };
    let ag = k.starts_with("\\\\") || k.starts_with("//");
    let uygun = !ag
        && p.is_absolute()
        && p.is_file()
        && p.extension()
            .and_then(|e| e.to_str())
            .is_some_and(|e| e.eq_ignore_ascii_case(uzanti));
    if uygun {
        Ok(p)
    } else {
        Err(format!(
            "Kart kitaplığı bu bilgisayarda tam yolu verilmiş bir .{uzanti} dosyası olmalı"
        ))
    }
}

/// Mali mühür isteği: kitaplık verilmezse bilinen yollardaki ilk kitaplık kullanılır. Kartla konuşma yavaş olabilir;
/// çağıran ayrı iş parçacığında çalıştırır.
fn muhur_istegi(v: &Value) -> Value {
    let no = v.get("no").cloned().unwrap_or(Value::Null);
    let hata = |m: String| json!({ "muhurYanit": { "no": no, "hata": m } });
    let kitaplik = match v.get("kitaplik").and_then(Value::as_str) {
        Some(k) if !k.is_empty() => match kitaplik_uygun(k) {
            Ok(p) => p,
            Err(m) => return hata(m),
        },
        _ => match denk_muhur::bilinen_kitapliklar().into_iter().next() {
            Some(k) => k,
            None => return hata("Bu bilgisayarda mali mühür kartı kitaplığı bulunamadı; kartın sürücüsünü kurun ya da kitaplık dosyasını seçin".into()),
        },
    };
    // Kitaplık başına tek bağlam: her istekte yeni bağlam açıp kapatmak (C_Finalize) aynı anda süren başka bir kart
    // işlemini bozar. Kart işlemleri de sırayla yapılır (kilit işlem boyunca tutulur).
    static KARTLAR: OnceLock<Mutex<HashMap<PathBuf, denk_muhur::Pkcs11>>> = OnceLock::new();
    let mut kartlar = KARTLAR
        .get_or_init(Default::default)
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    // Motor isteği beklemeyi bıraktıysa (zaman aşımı) kartla hiç konuşulmaz: kimse yanıtı beklemiyor, PIN boşa harcanmasın.
    if let Some(son) = v.get("son").and_then(Value::as_u64) {
        let simdi = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        if simdi > son {
            return hata("İstek zaman aşımına uğradı; yeniden deneyin".into());
        }
    }
    let p = match kartlar.get(&kitaplik) {
        Some(p) => p.clone(),
        None => match denk_muhur::ac(&kitaplik) {
            Ok(p) => {
                kartlar.insert(kitaplik.clone(), p.clone());
                p
            }
            Err(e) => return hata(e.to_string()),
        },
    };
    match v.get("islem").and_then(Value::as_str) {
        Some("listele") => match denk_muhur::listele(&p) {
            Ok(k) => {
                json!({ "muhurYanit": { "no": no, "kitaplik": kitaplik.display().to_string(), "kartlar": k.iter().map(|k| json!({
                "yuva": k.yuva, "etiket": k.etiket, "uretici": k.uretici, "seri": k.seri,
                "sertifikalar": k.sertifikalar.iter().map(|s| json!({ "kimlik": s.kimlik, "etiket": s.etiket, "der": onaltilik(&s.der) })).collect::<Vec<_>>(),
            })).collect::<Vec<_>>() } })
            }
            Err(e) => hata(e.to_string()),
        },
        Some("imzala") => {
            let (Some(yuva), Some(sertifika), Some(pin), Some(veri)) = (
                v.get("yuva").and_then(Value::as_u64),
                v.get("sertifika").and_then(Value::as_str),
                v.get("pin").and_then(Value::as_str),
                v.get("veri").and_then(Value::as_str).and_then(onaltiliktan),
            ) else {
                return hata("İmza isteği eksik".into());
            };
            match denk_muhur::imzala(&p, yuva, sertifika, pin, &veri) {
                Ok(i) => json!({ "muhurYanit": { "no": no, "imza": onaltilik(&i) } }),
                Err(e) => hata(e.to_string()),
            }
        }
        _ => hata("Bilinmeyen mühür işlemi".into()),
    }
}

/// Uygulamanın yanındaki paketlenmiş motor (Tauri externalBin onu ana programla aynı klasöre koyar).
fn paket_motoru() -> Option<PathBuf> {
    let ad = if cfg!(windows) {
        "denk-motor.exe"
    } else {
        "denk-motor"
    };
    let yol = std::env::current_exe().ok()?.parent()?.join(ad);
    yol.is_file().then_some(yol)
}

fn satir_gonder(girdi: &Arc<Mutex<Option<ChildStdin>>>, v: Value) {
    if let Some(g) = girdi.lock().expect("girdi kilidi").as_mut() {
        let _ = writeln!(g, "{v}");
        let _ = g.flush();
    }
}

/// Motorun çıktı satırını işler: anahtar kaydetme isteğine cevap verir, hazır bilgisini döndürür.
fn satir_isle(
    satir: &str,
    veri: &Path,
    girdi: &Arc<Mutex<Option<ChildStdin>>>,
) -> Option<MotorBilgisi> {
    let v: Value = serde_json::from_str(satir.trim()).ok()?;
    if let Some(a) = v.get("anahtarKaydet").and_then(Value::as_str) {
        let tamam = kasaya_yaz(veri, a);
        satir_gonder(girdi, json!({ "anahtarKaydedildi": tamam }));
        return None;
    }
    if let Some(istek) = v.get("sirIstek") {
        satir_gonder(girdi, sir_istegi(istek, veri));
        return None;
    }
    if let Some(istek) = v.get("muhurIstek").cloned() {
        let g = girdi.clone();
        std::thread::spawn(move || satir_gonder(&g, muhur_istegi(&istek)));
        return None;
    }
    serde_json::from_value(v).ok()
}

fn motoru_baslat(
    veri: &Path,
    eklenti: Option<PathBuf>,
    okuyucu: Option<PathBuf>,
    bitince: impl FnOnce() + Send + 'static,
) -> Result<(Child, Arc<Mutex<Option<ChildStdin>>>, MotorBilgisi), String> {
    let mut komut = match paket_motoru() {
        Some(motor) if std::env::var("DENK_NODE").is_err() => Command::new(motor),
        _ => {
            let kok = std::env::var("DENK_KOK")
                .unwrap_or_else(|_| concat!(env!("CARGO_MANIFEST_DIR"), "/../..").to_string());
            let node = std::env::var("DENK_NODE").unwrap_or_else(|_| "node".to_string());
            let mut k = Command::new(node);
            k.current_dir(kok).arg("scripts/motor.ts");
            k
        }
    };
    if let Some(e) = eklenti {
        komut.env("DENK_SQLITE_EKLENTI", e);
    }
    if let Some(o) = okuyucu {
        // Belge okuma (OCR, PDF) modülleri kaynak klasöründe durur; motor oradan yükler.
        komut.env("DENK_OKUYUCU", o);
    }
    #[cfg(windows)]
    {
        // Motor için ayrıca konsol penceresi açılmasın.
        use std::os::windows::process::CommandExt;
        komut.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let mut surec = komut
        .arg("--veri")
        .arg(veri)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()
        .map_err(|e| format!("Motor başlatılamadı: {e}"))?;
    let girdi = Arc::new(Mutex::new(surec.stdin.take()));
    satir_gonder(&girdi, json!({ "anahtar": kasadan_oku(veri) }));
    let cikti: ChildStdout = surec.stdout.take().ok_or("Motor çıktısı yok")?;
    let mut okuyucu = BufReader::new(cikti);
    let mut satir = String::new();
    let bilgi = loop {
        satir.clear();
        let n = okuyucu
            .read_line(&mut satir)
            .map_err(|e| format!("Motor yanıtı okunamadı: {e}"))?;
        if n == 0 {
            return Err("Motor açılamadı (çıktı kapandı)".into());
        }
        if let Some(b) = satir_isle(&satir, veri, &girdi) {
            break b;
        }
    };
    // Sonraki satırlar: kullanıcı kurtarma anahtarıyla kilidi açınca motor anahtarı kasaya yazdırır.
    let (veri2, girdi2) = (veri.to_path_buf(), girdi.clone());
    std::thread::spawn(move || {
        for s in okuyucu.lines().map_while(Result::ok) {
            satir_isle(&s, &veri2, &girdi2);
        }
        // Çıktı kapandı: motor çıktı. Bilerek durdurulmadıysa yeniden başlatılır.
        bitince();
    });
    Ok((surec, girdi, bilgi))
}

/// Derlemede verilmişse güncelleme ayarları (anahtar, adres). İkisi de yoksa güncelleme kapalıdır.
fn guncelleme_ayari() -> Option<(&'static str, &'static str)> {
    match (
        option_env!("DENK_GUNCELLEME_ANAHTARI"),
        option_env!("DENK_GUNCELLEME_ADRESI"),
    ) {
        (Some(a), Some(u)) if !a.is_empty() && !u.is_empty() => Some((a, u)),
        _ => None,
    }
}

#[derive(Serialize)]
struct YeniSurum {
    surum: String,
    simdiki: String,
    notlar: Option<String>,
    tarih: Option<String>,
}

fn guncelleyici(app: &tauri::AppHandle) -> Result<tauri_plugin_updater::Updater, String> {
    use tauri_plugin_updater::UpdaterExt;
    let (anahtar, adres) = guncelleme_ayari().ok_or("Bu sürümde otomatik güncelleme kapalı")?;
    let url = adres
        .parse()
        .map_err(|e| format!("Güncelleme adresi geçersiz: {e}"))?;
    app.updater_builder()
        .pubkey(anahtar)
        .endpoints(vec![url])
        .map_err(|e| e.to_string())?
        .build()
        .map_err(|e| e.to_string())
}

/// Yeni sürüm var mı? Yoksa null. Ağ yoksa ya da sunucu cevap vermezse hata metni döner (program çalışmaya devam eder).
#[tauri::command]
async fn guncelleme_denetle(app: tauri::AppHandle) -> Result<Option<YeniSurum>, String> {
    let g = guncelleyici(&app)?;
    let u = g
        .check()
        .await
        .map_err(|e| format!("Güncelleme denetlenemedi: {e}"))?;
    Ok(u.map(|u| YeniSurum {
        surum: u.version.clone(),
        simdiki: u.current_version.clone(),
        notlar: u.body.clone(),
        tarih: u.date.map(|d| d.to_string()),
    }))
}

/// Motoru düzgünce kapatır: girdisi kapanınca veritabanını kapatıp çıkar.
fn motoru_durdur(app: &tauri::AppHandle) {
    if let Some(motor) = app.try_state::<Motor>() {
        motor.kapaniyor.store(true, Ordering::SeqCst);
        let girdi = motor.girdi.lock().expect("girdi kilidi").clone();
        drop(girdi.lock().expect("girdi kilidi").take());
        if let Some(mut surec) = motor.surec.lock().expect("motor kilidi").take() {
            let _ = surec.wait();
        }
    }
}

/// Kullanıcı onayıyla: indirir, imzayı doğrular, motoru kapatır, kurar ve programı yeniden başlatır.
#[tauri::command]
async fn guncelleme_kur(app: tauri::AppHandle) -> Result<(), String> {
    let g = guncelleyici(&app)?;
    let u = g
        .check()
        .await
        .map_err(|e| format!("Güncelleme denetlenemedi: {e}"))?
        .ok_or("Yeni sürüm yok")?;
    // İndirme ve imza doğrulaması motor çalışırken yapılır; kurulumdan hemen önce motor kapatılır (Windows'ta
    // kurulum programı çalışan dosyaların üzerine yazamaz).
    // İlerleme pencereye "guncelleme-ilerleme" olayıyla gider: [indirilen bayt, toplam bayt (bilinmiyorsa null)].
    let pencere = app.clone();
    let mut indirilen: u64 = 0;
    let paket = u
        .download(
            move |parca, toplam| {
                indirilen += parca as u64;
                let _ = pencere.emit("guncelleme-ilerleme", (indirilen, toplam));
            },
            || {},
        )
        .await
        .map_err(|e| format!("Güncelleme indirilemedi ya da imzası doğrulanamadı: {e}"))?;
    motoru_durdur(&app);
    if let Err(e) = u.install(paket) {
        // Motor kapatıldı ama kurulum olmadı: program motorsuz kalmasın diye eski sürümle yeniden açılır.
        eprintln!("Güncelleme kurulamadı: {e}");
    }
    app.restart();
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            // Veritabanı kullanıcının uygulama veri klasöründe durur; program güncellense de silinmez.
            let klasor = app.path().app_data_dir()?;
            std::fs::create_dir_all(&klasor)?;
            let kaynak = app.path().resource_dir().ok();
            let eklenti = kaynak
                .as_ref()
                .map(|d| d.join("denk-sqlite.node"))
                .filter(|p| p.is_file());
            let okuyucu = kaynak
                .as_ref()
                .map(|d| d.join("denk-okuyucu"))
                .filter(|p| p.is_dir());
            let ayar = MotorAyari {
                veri: klasor.join("denk.db"),
                eklenti,
                okuyucu,
            };
            let h = app.handle().clone();
            let (surec, girdi, bilgi) = motoru_baslat(
                &ayar.veri,
                ayar.eklenti.clone(),
                ayar.okuyucu.clone(),
                move || motor_bitti(h),
            )?;
            app.manage(Motor {
                bilgi: Mutex::new(bilgi),
                surec: Mutex::new(Some(surec)),
                girdi: Mutex::new(girdi),
                ayar,
                kapaniyor: AtomicBool::new(false),
                cokusler: Mutex::new(Vec::new()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            motor_bilgisi,
            guncelleme_denetle,
            guncelleme_kur
        ])
        .build(tauri::generate_context!())
        .expect("Denk açılamadı")
        .run(|app, olay| {
            if let tauri::RunEvent::Exit = olay {
                motoru_durdur(app);
            }
        });
}
