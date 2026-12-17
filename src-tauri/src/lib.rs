//! StudyKit desktop shell (Tauri v2).
//!
//! Commands exposed to the front end (`invoke(name, args)`; argument keys are camelCase on the
//! JS side — every argument here is a single word, so they are spelled the same):
//!
//! | command        | args                          | returns                                   |
//! |----------------|-------------------------------|-------------------------------------------|
//! | `load_state`   | –                             | `string` (state JSON, `""` if none saved) |
//! | `save_state`   | `{ json }`                    | `null` (atomic write of `state.json`)     |
//! | `core_info`    | –                             | `{ version, coreVersion, dataDir, statePath }` |
//! | `srs_new_card` | `{ key, now }`                | `SrsCard`                                 |
//! | `srs_grade`    | `{ card, ok, now }`           | `SrsCard`                                 |
//! | `nt_gcd`       | `{ a, b }`                    | `number`                                  |
//! | `nt_egcd`      | `{ a, b }`                    | `{ g, x, y }`                             |
//! | `nt_mod_pow`   | `{ a, e, n }`                 | `number`                                  |
//! | `nt_mod_inv`   | `{ a, n }`                    | `number \| null`                          |
//! | `nt_phi`       | `{ n }`                       | `number`                                  |
//! | `nt_order`     | `{ a, n }`                    | `number \| null`                          |
//! | `nt_crt`       | `{ a, m, b, n }`              | `{ x, modulus } \| null`                  |
//! | `nt_is_prime`  | `{ n }`                       | `boolean`                                 |
//! | `nt_factor`    | `{ n }`                       | `[p, k][]`                                |
//! | `re_parse`     | `{ pattern }`                 | `string` (normalised print) or error      |
//! | `re_match`     | `{ pattern, input, simp }`      | `boolean` or error                        |
//! | `re_trace`     | `{ pattern, input, simp }`      | `{ ch, raw, re, size }[]` or error        |
//!
//! Errors are returned as rejected promises carrying a string message.

use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use tauri::Manager;

use studykit_core::regex as rx;
use studykit_core::{numtheory, srs};

const STATE_FILE: &str = "state.json";

/* ------------------------------------------------------------------ state */

fn data_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|e| format!("cannot resolve the app data directory: {}", e))
}

fn state_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join(STATE_FILE))
}

/// The saved state JSON, or an empty string when nothing has been saved yet.
#[tauri::command]
fn load_state(app: tauri::AppHandle) -> Result<String, String> {
    let path = state_path(&app)?;
    if !path.exists() {
        return Ok(String::new());
    }
    fs::read_to_string(&path).map_err(|e| format!("cannot read {}: {}", path.display(), e))
}

/// Write the state JSON atomically: write `state.json.tmp`, flush to disk, rename over `state.json`.
/// The previous file is kept as `state.json.bak`.
#[tauri::command]
fn save_state(app: tauri::AppHandle, json: String) -> Result<(), String> {
    if serde_json::from_str::<serde_json::Value>(&json).is_err() {
        return Err("refusing to save: state is not valid JSON".to_string());
    }
    let dir = data_dir(&app)?;
    fs::create_dir_all(&dir).map_err(|e| format!("cannot create {}: {}", dir.display(), e))?;
    let path = dir.join(STATE_FILE);
    let tmp = dir.join("state.json.tmp");
    let bak = dir.join("state.json.bak");
    {
        let mut f = fs::File::create(&tmp).map_err(|e| format!("cannot create {}: {}", tmp.display(), e))?;
        f.write_all(json.as_bytes())
            .map_err(|e| format!("cannot write {}: {}", tmp.display(), e))?;
        f.sync_all().map_err(|e| format!("cannot flush {}: {}", tmp.display(), e))?;
    }
    if path.exists() {
        // best effort: a failed backup must not block the save
        let _ = fs::copy(&path, &bak);
    }
    fs::rename(&tmp, &path).map_err(|e| format!("cannot replace {}: {}", path.display(), e))?;
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct CoreInfo {
    version: String,
    core_version: String,
    data_dir: String,
    state_path: String,
}

#[tauri::command]
fn core_info(app: tauri::AppHandle) -> CoreInfo {
    let dir = data_dir(&app).map(|p| p.display().to_string()).unwrap_or_default();
    let state = state_path(&app).map(|p| p.display().to_string()).unwrap_or_default();
    CoreInfo {
        version: app.package_info().version.to_string(),
        core_version: studykit_core::version().to_string(),
        data_dir: dir,
        state_path: state,
    }
}

/* ------------------------------------------------------------------ srs */

/// Mirrors the TS `SrsCard` (field names identical).
#[derive(Serialize, Deserialize, Clone, Debug)]
struct SrsCard {
    key: String,
    ease: f64,
    interval: f64,
    reps: u32,
    lapses: u32,
    due: f64,
    last: Option<f64>,
}

fn to_core(c: &SrsCard) -> srs::Card {
    srs::Card {
        key: c.key.clone(),
        ease: c.ease,
        interval: c.interval,
        reps: c.reps,
        lapses: c.lapses,
        due: c.due as i64,
        last: c.last.map(|t| t as i64),
    }
}

fn from_core(c: &srs::Card) -> SrsCard {
    SrsCard {
        key: c.key.clone(),
        ease: c.ease,
        interval: c.interval,
        reps: c.reps,
        lapses: c.lapses,
        due: c.due as f64,
        last: c.last.map(|t| t as f64),
    }
}

#[tauri::command]
fn srs_new_card(key: String, now: f64) -> SrsCard {
    from_core(&srs::new_card(&key, now as i64))
}

#[tauri::command]
fn srs_grade(card: SrsCard, ok: bool, now: f64) -> SrsCard {
    from_core(&srs::grade(&to_core(&card), ok, now as i64))
}

/* ------------------------------------------------------------------ number theory */

#[derive(Serialize)]
struct Egcd {
    g: i64,
    x: i64,
    y: i64,
}

#[derive(Serialize)]
struct Crt {
    x: u64,
    modulus: u64,
}

#[tauri::command]
fn nt_gcd(a: u64, b: u64) -> u64 {
    numtheory::gcd(a, b)
}

#[tauri::command]
fn nt_egcd(a: i64, b: i64) -> Result<Egcd, String> {
    let (g, x, y) = numtheory::egcd(a as i128, b as i128);
    let conv = |v: i128| i64::try_from(v).map_err(|_| "result does not fit in 64 bits".to_string());
    Ok(Egcd { g: conv(g)?, x: conv(x)?, y: conv(y)? })
}

#[tauri::command]
fn nt_mod_pow(a: u64, e: u64, n: u64) -> u64 {
    numtheory::mod_pow(a, e, n)
}

#[tauri::command]
fn nt_mod_inv(a: i64, n: u64) -> Option<u64> {
    numtheory::mod_inv(a, n)
}

#[tauri::command]
fn nt_phi(n: u64) -> u64 {
    numtheory::phi(n)
}

#[tauri::command]
fn nt_order(a: u64, n: u64) -> Option<u64> {
    numtheory::order(a, n)
}

#[tauri::command]
fn nt_crt(a: i64, m: u64, b: i64, n: u64) -> Option<Crt> {
    numtheory::crt(a, m, b, n).map(|(x, modulus)| Crt { x, modulus })
}

#[tauri::command]
fn nt_is_prime(n: u64) -> bool {
    numtheory::is_prime(n)
}

#[tauri::command]
fn nt_factor(n: u64) -> Vec<(u64, u32)> {
    numtheory::factor(n)
}

/* ------------------------------------------------------------------ regex */

#[derive(Serialize)]
struct TraceStep {
    ch: Option<String>,
    raw: String,
    re: String,
    size: usize,
}

#[tauri::command]
fn re_parse(pattern: String) -> Result<String, String> {
    rx::parse(&pattern).map(|r| r.to_string())
}

#[tauri::command]
fn re_match(pattern: String, input: String, simp: bool) -> Result<bool, String> {
    let r = rx::parse(&pattern)?;
    Ok(rx::matcher(&r, &input, simp))
}

#[tauri::command]
fn re_trace(pattern: String, input: String, simp: bool) -> Result<Vec<TraceStep>, String> {
    let r = rx::parse(&pattern)?;
    if input.chars().count() > 64 {
        return Err("input too long to trace (max 64 characters)".to_string());
    }
    let steps = rx::trace(&r, &input, simp);
    Ok(steps
        .into_iter()
        .map(|s| TraceStep {
            ch: s.ch.map(|c| c.to_string()),
            raw: s.raw,
            re: s.re,
            size: s.size,
        })
        .collect())
}

/* ------------------------------------------------------------------ entry */

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            load_state,
            save_state,
            core_info,
            srs_new_card,
            srs_grade,
            nt_gcd,
            nt_egcd,
            nt_mod_pow,
            nt_mod_inv,
            nt_phi,
            nt_order,
            nt_crt,
            nt_is_prime,
            nt_factor,
            re_parse,
            re_match,
            re_trace
        ])
        .run(tauri::generate_context!())
        .expect("error while running StudyKit");
}
