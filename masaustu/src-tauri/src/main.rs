// Nizam masaüstü kabuğu (Tauri 2).
//
// Görevi yalnız iki şey: pencereyi açmak ve iş kuralları motorunu (src/arayuz/motor.ts, Node) yan süreç olarak
// çalıştırmak. Hesap, kayıt, vergi mantığı burada yazılmaz; hepsi motorda ve testli.
//
// Akış: motor başlar, ilk satırda {"port","belirtec"} yazar. Pencere bu bilgiyi `motor_bilgisi` komutuyla alır ve
// motorla yalnız 127.0.0.1 üzerinden, belirteçle konuşur. Pencere kapanınca motorun girdisi kapatılır; motor
// veritabanını düzgünce kapatıp çıkar.
//
// Dağıtım: motor `node scripts/paketle.ts` ile Node gerektirmeyen tek dosyaya çevrilir ve Tauri "externalBin" olarak
// uygulamanın yanına koyar (nizam-motor[.exe]). Müşterinin bilgisayarında Node kurulu olması gerekmez.
// Geliştirme: yanında paket yoksa motor `node scripts/motor.ts` ile çalışır (NIZAM_NODE ile başka bir node, NIZAM_KOK
// ile başka bir proje klasörü verilebilir).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::io::{BufRead, BufReader};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::Manager;

#[derive(Clone, Serialize, Deserialize)]
struct MotorBilgisi {
    port: u16,
    belirtec: String,
}

struct Motor {
    bilgi: MotorBilgisi,
    surec: Mutex<Option<Child>>,
}

#[tauri::command]
fn motor_bilgisi(motor: tauri::State<'_, Motor>) -> MotorBilgisi {
    motor.bilgi.clone()
}

/// Uygulamanın yanındaki paketlenmiş motor (Tauri externalBin onu ana programla aynı klasöre koyar).
fn paket_motoru() -> Option<std::path::PathBuf> {
    let ad = if cfg!(windows) { "nizam-motor.exe" } else { "nizam-motor" };
    let yol = std::env::current_exe().ok()?.parent()?.join(ad);
    yol.is_file().then_some(yol)
}

fn motoru_baslat(veri: &Path) -> Result<(Child, MotorBilgisi), String> {
    let mut komut = match paket_motoru() {
        Some(motor) if std::env::var("NIZAM_NODE").is_err() => Command::new(motor),
        _ => {
            let kok = std::env::var("NIZAM_KOK")
                .unwrap_or_else(|_| concat!(env!("CARGO_MANIFEST_DIR"), "/../..").to_string());
            let node = std::env::var("NIZAM_NODE").unwrap_or_else(|_| "node".to_string());
            let mut k = Command::new(node);
            k.current_dir(kok).arg("--disable-warning=ExperimentalWarning").arg("scripts/motor.ts");
            k
        }
    };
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
    let cikti = surec.stdout.take().ok_or("Motor çıktısı yok")?;
    let mut satir = String::new();
    BufReader::new(cikti)
        .read_line(&mut satir)
        .map_err(|e| format!("Motor yanıtı okunamadı: {e}"))?;
    let bilgi: MotorBilgisi = serde_json::from_str(satir.trim())
        .map_err(|e| format!("Motor yanıtı anlaşılamadı ({satir:?}): {e}"))?;
    Ok((surec, bilgi))
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            // Veritabanı kullanıcının uygulama veri klasöründe durur; program güncellense de silinmez.
            let klasor = app.path().app_data_dir()?;
            std::fs::create_dir_all(&klasor)?;
            let (surec, bilgi) = motoru_baslat(&klasor.join("nizam.db"))?;
            app.manage(Motor { bilgi, surec: Mutex::new(Some(surec)) });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![motor_bilgisi])
        .build(tauri::generate_context!())
        .expect("Nizam açılamadı")
        .run(|app, olay| {
            if let tauri::RunEvent::Exit = olay {
                if let Some(motor) = app.try_state::<Motor>() {
                    if let Some(mut surec) = motor.surec.lock().expect("motor kilidi").take() {
                        drop(surec.stdin.take()); // motor girdisi kapanınca veritabanını kapatıp çıkar
                        let _ = surec.wait();
                    }
                }
            }
        });
}
