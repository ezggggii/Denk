//! Mali mühür ve e-imza kartlarına PKCS#11 ile bağlantı (hizmet: vergi.edefter).
//!
//! Türkiye'de mali mühür Kamu SM'den akıllı kart ya da USB belirteç olarak verilir; kartın üreticisinin PKCS#11 kitaplığı
//! (ör. AKİS için akisp11) bilgisayara kurulur. Denk bu kitaplığı yükler, karttaki sertifikaları listeler ve yalnız
//! verilen baytların SHA-256 + RSA PKCS#1 v1.5 (CKM_SHA256_RSA_PKCS) imzasını kartta attırır. Özel anahtar kartı terk
//! etmez; PIN yalnız o imza için kullanılır, saklanmaz. e-Defter XAdES imzası (src/edefter/imza.ts) bu imzayı kullanır.

use cryptoki::context::{CInitializeArgs, CInitializeFlags};
use cryptoki::mechanism::Mechanism;
use cryptoki::object::{Attribute, AttributeType, CertificateType, ObjectClass, ObjectHandle};
use cryptoki::session::{Session, UserType};
use cryptoki::slot::Slot;
use cryptoki::types::AuthPin;
use std::path::{Path, PathBuf};

/// Yüklü PKCS#11 kitaplığı (kabuk bunu kitaplık başına bir kez açıp saklar).
pub use cryptoki::context::Pkcs11;

/// Karttaki bir sertifika.
#[derive(Debug, Clone)]
pub struct Sertifika {
    /// CKA_ID (onaltılık); özel anahtar aynı kimlikle bulunur
    pub kimlik: String,
    pub etiket: String,
    /// DER kodlu X.509
    pub der: Vec<u8>,
}

/// Takılı bir kart (yuva).
#[derive(Debug, Clone)]
pub struct Kart {
    pub yuva: u64,
    pub etiket: String,
    pub uretici: String,
    pub seri: String,
    pub sertifikalar: Vec<Sertifika>,
}

#[derive(Debug)]
pub enum MuhurHatasi {
    Kitaplik(String),
    Kart(String),
    Pin(String),
    Bulunamadi(String),
}
impl std::fmt::Display for MuhurHatasi {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            MuhurHatasi::Kitaplik(m) => write!(f, "Kart kitaplığı yüklenemedi: {m}"),
            MuhurHatasi::Kart(m) => write!(f, "Kartla konuşulamadı: {m}"),
            MuhurHatasi::Pin(m) => write!(f, "PIN kabul edilmedi: {m}"),
            MuhurHatasi::Bulunamadi(m) => write!(f, "{m}"),
        }
    }
}
impl std::error::Error for MuhurHatasi {}

fn kart_hatasi(e: cryptoki::error::Error) -> MuhurHatasi {
    MuhurHatasi::Kart(e.to_string())
}

/// İşletim sistemine göre bilinen PKCS#11 kitaplık yolları (yalnız var olanlar). Listede olmayan kart için kullanıcı
/// kitaplığın yolunu kendisi seçer.
pub fn bilinen_kitapliklar() -> Vec<PathBuf> {
    let adaylar: &[&str] = if cfg!(windows) {
        &[
            r"C:\Windows\System32\akisp11.dll",
            r"C:\Windows\System32\eTPKCS11.dll",
            r"C:\Windows\System32\acospkcs11.dll",
        ]
    } else if cfg!(target_os = "macos") {
        &[
            "/usr/local/lib/libakisp11.dylib",
            "/Library/Frameworks/eToken.framework/Versions/Current/libeToken.dylib",
            "/usr/local/lib/libeTPkcs11.dylib",
        ]
    } else {
        &[
            "/usr/lib/libakisp11.so",
            "/usr/local/lib/libakisp11.so",
            "/usr/lib/libeTPkcs11.so",
            "/usr/lib/x86_64-linux-gnu/libeToken.so",
        ]
    };
    adaylar.iter().map(PathBuf::from).filter(|p| p.is_file()).collect()
}

/// Kitaplığı yükler. Çok iş parçacıklı kullanım için işletim sistemi kilitleri istenir.
pub fn ac(kitaplik: &Path) -> Result<Pkcs11, MuhurHatasi> {
    let p = Pkcs11::new(kitaplik).map_err(|e| MuhurHatasi::Kitaplik(e.to_string()))?;
    match p.initialize(CInitializeArgs::new(CInitializeFlags::OS_LOCKING_OK)) {
        Ok(()) | Err(cryptoki::error::Error::Pkcs11(cryptoki::error::RvError::CryptokiAlreadyInitialized, _)) => Ok(p),
        Err(e) => Err(MuhurHatasi::Kitaplik(e.to_string())),
    }
}

fn metin(b: &[u8]) -> String {
    String::from_utf8_lossy(b).trim_end_matches(['\0', ' ']).to_string()
}

fn sertifikalar(s: &Session) -> Result<Vec<Sertifika>, MuhurHatasi> {
    let bul = [
        Attribute::Class(ObjectClass::CERTIFICATE),
        Attribute::CertificateType(CertificateType::X_509),
    ];
    let mut v = Vec::new();
    for h in s.find_objects(&bul).map_err(kart_hatasi)? {
        let a = s
            .get_attributes(h, &[AttributeType::Id, AttributeType::Label, AttributeType::Value])
            .map_err(kart_hatasi)?;
        let (mut kimlik, mut etiket, mut der) = (String::new(), String::new(), Vec::new());
        for x in a {
            match x {
                Attribute::Id(b) => kimlik = b.iter().map(|c| format!("{c:02x}")).collect(),
                Attribute::Label(b) => etiket = metin(&b),
                Attribute::Value(b) => der = b,
                _ => {}
            }
        }
        if !der.is_empty() {
            v.push(Sertifika { kimlik, etiket, der });
        }
    }
    Ok(v)
}

/// Takılı kartları ve sertifikalarını listeler (PIN gerekmez; sertifikalar kartta açıktır).
pub fn listele(p: &Pkcs11) -> Result<Vec<Kart>, MuhurHatasi> {
    let mut kartlar = Vec::new();
    for yuva in p.get_slots_with_token().map_err(kart_hatasi)? {
        let t = p.get_token_info(yuva).map_err(kart_hatasi)?;
        if !t.token_initialized() {
            continue; // kurulmamış (boş) kart ya da sürücünün yedek yuvası
        }
        let s = p.open_ro_session(yuva).map_err(kart_hatasi)?;
        kartlar.push(Kart {
            yuva: yuva.id(),
            etiket: t.label().trim().to_string(),
            uretici: t.manufacturer_id().trim().to_string(),
            seri: t.serial_number().trim().to_string(),
            sertifikalar: sertifikalar(&s)?,
        });
    }
    Ok(kartlar)
}

fn yuva_bul(p: &Pkcs11, yuva: u64) -> Result<Slot, MuhurHatasi> {
    p.get_slots_with_token()
        .map_err(kart_hatasi)?
        .into_iter()
        .find(|s| s.id() == yuva)
        .ok_or_else(|| MuhurHatasi::Bulunamadi("Kart takılı değil ya da çıkarıldı".into()))
}

fn onaltilik(s: &str) -> Result<Vec<u8>, MuhurHatasi> {
    if s.len() % 2 != 0 || !s.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(MuhurHatasi::Bulunamadi("Sertifika kimliği geçersiz".into()));
    }
    Ok((0..s.len()).step_by(2).map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap()).collect())
}

fn anahtar_bul(s: &Session, kimlik: &[u8]) -> Result<ObjectHandle, MuhurHatasi> {
    let bul = [Attribute::Class(ObjectClass::PRIVATE_KEY), Attribute::Id(kimlik.to_vec())];
    s.find_objects(&bul)
        .map_err(kart_hatasi)?
        .into_iter()
        .next()
        .ok_or_else(|| MuhurHatasi::Bulunamadi("Sertifikaya ait özel anahtar kartta bulunamadı".into()))
}

/// Verilen baytların SHA-256 özetini kartta RSA PKCS#1 v1.5 ile imzalar. PIN yanlışsa kart kilitlenmeden önce
/// kalan deneme sayısı kartın kendi kuralıdır; burada tekrar denenmez.
pub fn imzala(p: &Pkcs11, yuva: u64, sertifika_kimligi: &str, pin: &str, veri: &[u8]) -> Result<Vec<u8>, MuhurHatasi> {
    let kimlik = onaltilik(sertifika_kimligi)?;
    let s = p.open_ro_session(yuva_bul(p, yuva)?).map_err(kart_hatasi)?;
    s.login(UserType::User, Some(&AuthPin::new(pin.to_string().into())))
        .map_err(|e| MuhurHatasi::Pin(e.to_string()))?;
    let sonuc = anahtar_bul(&s, &kimlik).and_then(|k| s.sign(&Mechanism::Sha256RsaPkcs, k, veri).map_err(kart_hatasi));
    let _ = s.logout();
    sonuc
}
