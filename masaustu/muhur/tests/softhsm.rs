//! SoftHSM (yazılım PKCS#11 kartı) ile uçtan uca deneme: kart listelenir, sertifika görünür, kartta imza atılır ve
//! imza karttaki açık anahtarla OpenSSL'de doğrulanır. SoftHSM kurulu değilse deneme atlanır (CI'da atlanmaz, hata verir).
//! Kurulum: Ubuntu `apt install softhsm2`, macOS `brew install softhsm`.
use cryptoki::mechanism::Mechanism;
use cryptoki::object::{Attribute, AttributeType, CertificateType, ObjectClass};
use cryptoki::session::UserType;
use cryptoki::types::AuthPin;
use std::path::{Path, PathBuf};
use std::process::Command;

fn softhsm() -> Option<PathBuf> {
    ["/usr/lib/softhsm/libsofthsm2.so", "/usr/lib/x86_64-linux-gnu/softhsm/libsofthsm2.so", "/usr/local/lib/softhsm/libsofthsm2.so", "/opt/homebrew/lib/softhsm/libsofthsm2.so"]
        .iter().map(PathBuf::from).find(|p| p.is_file())
}

fn calistir(k: &mut Command) { let c = k.output().expect("komut"); assert!(c.status.success(), "{}", String::from_utf8_lossy(&c.stderr)); }

/// ASN.1 DER: RSAPublicKey ::= SEQUENCE { modulus INTEGER, publicExponent INTEGER }
fn der_tam(b: &[u8]) -> Vec<u8> {
    let mut v = b.to_vec();
    while v.len() > 1 && v[0] == 0 { v.remove(0); }
    if v[0] & 0x80 != 0 { v.insert(0, 0); }
    let mut o = vec![0x02]; o.extend(der_uzunluk(v.len())); o.extend(v); o
}
fn der_uzunluk(n: usize) -> Vec<u8> {
    if n < 0x80 { vec![n as u8] } else if n < 0x100 { vec![0x81, n as u8] } else { vec![0x82, (n >> 8) as u8, n as u8] }
}

#[test]
fn softhsm_ile_listele_ve_imzala() {
    let Some(kitaplik) = softhsm() else {
        // CI'da SoftHSM kurulur; bulunamazsa deneme sessizce geçmesin.
        assert!(std::env::var_os("CI").is_none(), "CI'da SoftHSM bulunamadı; deneme atlanamaz");
        eprintln!("SoftHSM yok; atlandı");
        return;
    };
    let dizin = std::env::temp_dir().join(format!("denk-muhur-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dizin);
    std::fs::create_dir_all(dizin.join("tokens")).unwrap();
    let conf = dizin.join("softhsm2.conf");
    std::fs::write(&conf, format!("directories.tokendir = {}\nobjectstore.backend = file\n", dizin.join("tokens").display())).unwrap();
    std::env::set_var("SOFTHSM2_CONF", &conf);
    calistir(Command::new("softhsm2-util").args(["--init-token", "--free", "--label", "DENK DENEME", "--pin", "123456", "--so-pin", "654321"]));
    // Sertifika (yalnız listeleme için; içeriği kartın anahtarıyla ilgisiz olabilir)
    let pem = dizin.join("s.pem"); let der = dizin.join("s.der");
    calistir(Command::new("openssl").args(["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout"]).arg(dizin.join("k.pem")).args(["-subj", "/CN=Deneme Mali Muhur", "-days", "1", "-out"]).arg(&pem));
    calistir(Command::new("openssl").args(["x509", "-outform", "DER", "-in"]).arg(&pem).arg("-out").arg(&der));
    let sertifika = std::fs::read(&der).unwrap();

    let p = denk_muhur::ac(Path::new(&kitaplik)).expect("kitaplık");
    let yuva = p.get_slots_with_token().unwrap()[0];
    let kimlik = vec![0xA1, 0x02];
    let (modulus, us) = {
        let s = p.open_rw_session(yuva).unwrap();
        s.login(UserType::User, Some(&AuthPin::new("123456".to_string().into()))).unwrap();
        let (acik, _) = s.generate_key_pair(&Mechanism::RsaPkcsKeyPairGen,
            &[Attribute::Token(true), Attribute::Verify(true), Attribute::ModulusBits(2048.into()), Attribute::PublicExponent(vec![1, 0, 1]), Attribute::Id(kimlik.clone())],
            &[Attribute::Token(true), Attribute::Private(true), Attribute::Sensitive(true), Attribute::Extractable(false), Attribute::Sign(true), Attribute::Id(kimlik.clone())]).unwrap();
        s.create_object(&[Attribute::Class(ObjectClass::CERTIFICATE), Attribute::CertificateType(CertificateType::X_509), Attribute::Token(true),
            Attribute::Id(kimlik.clone()), Attribute::Label(b"Mali Muhur".to_vec()), Attribute::Subject(vec![0x30, 0x00]), Attribute::Value(sertifika.clone())]).unwrap();
        let a = s.get_attributes(acik, &[AttributeType::Modulus, AttributeType::PublicExponent]).unwrap();
        let (mut m, mut e) = (vec![], vec![]);
        for x in a { match x { Attribute::Modulus(v) => m = v, Attribute::PublicExponent(v) => e = v, _ => {} } }
        (m, e)
    };

    let kartlar = denk_muhur::listele(&p).unwrap();
    assert_eq!(kartlar.len(), 1);
    assert_eq!(kartlar[0].etiket, "DENK DENEME");
    assert_eq!(kartlar[0].sertifikalar.len(), 1);
    assert_eq!(kartlar[0].sertifikalar[0].kimlik, "a102");
    assert_eq!(kartlar[0].sertifikalar[0].etiket, "Mali Muhur");
    assert_eq!(kartlar[0].sertifikalar[0].der, sertifika);

    // Yanlış PIN reddedilir, imza atılmaz.
    assert!(matches!(denk_muhur::imzala(&p, kartlar[0].yuva, "a102", "000000", b"x"), Err(denk_muhur::MuhurHatasi::Pin(_))));
    // Olmayan sertifika kimliği
    assert!(matches!(denk_muhur::imzala(&p, kartlar[0].yuva, "ff", "123456", b"x"), Err(denk_muhur::MuhurHatasi::Bulunamadi(_))));

    let veri = "<ds:SignedInfo>Denk e-Defter deneme</ds:SignedInfo>".as_bytes();
    let imza = denk_muhur::imzala(&p, kartlar[0].yuva, "a102", "123456", veri).unwrap();
    assert_eq!(imza.len(), 256);

    // OpenSSL ile karttaki açık anahtarla doğrula.
    let mut govde = der_tam(&modulus); govde.extend(der_tam(&us));
    let mut rsa = vec![0x30]; rsa.extend(der_uzunluk(govde.len())); rsa.extend(govde);
    std::fs::write(dizin.join("acik.der"), rsa).unwrap();
    calistir(Command::new("openssl").args(["rsa", "-RSAPublicKey_in", "-inform", "DER", "-in"]).arg(dizin.join("acik.der")).args(["-pubout", "-out"]).arg(dizin.join("acik.pem")));
    std::fs::write(dizin.join("veri"), veri).unwrap();
    std::fs::write(dizin.join("imza"), &imza).unwrap();
    let d = Command::new("openssl").args(["dgst", "-sha256", "-verify"]).arg(dizin.join("acik.pem")).arg("-signature").arg(dizin.join("imza")).arg(dizin.join("veri")).output().unwrap();
    assert!(String::from_utf8_lossy(&d.stdout).contains("Verified OK"), "{}", String::from_utf8_lossy(&d.stderr));
    let _ = std::fs::remove_dir_all(&dizin);
}
