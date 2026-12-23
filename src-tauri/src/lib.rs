use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::Manager;

mod netease_local;

// =============================================================
// Netease API client (local Netease_url preferred; legacy hosted API optional)
// =============================================================
//
// All endpoints are POST with body { ...params, timestamp, ip }.
// The IP is fetched once via /api/ip and cached.
//
// API base URL priority:
//   1. Runtime override set via set_api_base()    ← from frontend settings
//   2. TRACKBOX_NETEASE_API env var                 ← advanced user
//   3. Local Netease_url service                    ← safe default (D-002)
// =============================================================

const PUBLIC_API_BASE: &str = "https://nextmusic.toubiec.cn";

// Runtime override set by the frontend via set_api_base command
static RUNTIME_API_BASE: Mutex<Option<String>> = Mutex::new(None);

fn get_api_base() -> String {
    // 1. Runtime override
    if let Ok(guard) = RUNTIME_API_BASE.lock() {
        if let Some(url) = guard.as_ref() {
            if !url.is_empty() {
                return url.clone();
            }
        }
    }
    // 2. Env var
    if let Ok(url) = std::env::var("TRACKBOX_NETEASE_API").or_else(|_| std::env::var("BGMTAG_NETEASE_API")) {
        if !url.is_empty() {
            return url;
        }
    }
    // 3. The hosted instance at PUBLIC_API_BASE is no longer resolvable; a
    // persistent local service is the working default. Keep the constant so
    // legacy base classification remains explicit.
    let _ = PUBLIC_API_BASE;
    netease_local::DEFAULT_LOCAL_API.to_string()
}

// Cached IP info from /api/ip - fetched once per session
static CACHED_IP: Mutex<Option<(String, std::time::Instant)>> = Mutex::new(None);
const IP_CACHE_TTL_SECS: u64 = 300; // 5 minutes

async fn get_or_refresh_ip() -> String {
    {
        let guard = CACHED_IP.lock().unwrap();
        if let Some((ip, when)) = guard.as_ref() {
            if when.elapsed().as_secs() < IP_CACHE_TTL_SECS {
                return ip.clone();
            }
        }
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .unwrap();
    let base = get_api_base();
    let url = format!("{}/api/ip", base.trim_end_matches('/'));
    if let Ok(resp) = client.post(&url).json(&serde_json::json!({})).send().await {
        if let Ok(json) = resp.json::<serde_json::Value>().await {
            if let Some(ip) = json.get("data").and_then(|d| d.get("ip")).and_then(|i| i.as_str()) {
                let mut guard = CACHED_IP.lock().unwrap();
                *guard = Some((ip.to_string(), std::time::Instant::now()));
                return ip.to_string();
            }
        }
    }
    "127.0.0.1".to_string()
}

// Ping uses /api/ip since /health doesn't exist on public API
#[derive(Serialize, Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
struct PingResult {
    ok: bool,
    url: String,
    status: Option<u16>,
    elapsed_ms: u128,
    error: Option<String>,
    api_type: String,
}

#[tauri::command]
async fn netease_ping() -> Result<PingResult, String> {
    let started = std::time::Instant::now();
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .map_err(|e| e.to_string())?;
    let base = get_api_base();
    let is_public = base.starts_with(PUBLIC_API_BASE);
    let is_local = netease_local::is_local_base(&base);
    let api_type = if is_public {
        "public".to_string()
    } else if is_local {
        "local".to_string()
    } else {
        "custom".to_string()
    };

    // Local Netease_url exposes curl-friendly /health. Probing it avoids the
    // false negative from the hosted API's old /api/ip route (D-002).
    if is_local {
        let url = format!("{}/health", base.trim_end_matches('/'));
        return match client.get(&url).send().await {
            Ok(resp) => {
                let status = resp.status();
                let ok = status.is_success();
                Ok(PingResult {
                    ok,
                    url,
                    status: Some(status.as_u16()),
                    elapsed_ms: started.elapsed().as_millis(),
                    error: if ok { None } else { Some(format!("HTTP {}", status.as_u16())) },
                    api_type,
                })
            }
            Err(e) => Ok(PingResult {
                ok: false,
                url,
                status: None,
                elapsed_ms: started.elapsed().as_millis(),
                error: Some(format!("无法连接本地服务，请先启动 Netease_url: {e}")),
                api_type,
            }),
        };
    }

    let url = format!("{}/api/ip", base.trim_end_matches('/'));
    match client.post(&url).json(&serde_json::json!({})).send().await {
        Ok(resp) => Ok(PingResult {
            ok: resp.status().is_success(),
            url,
            status: Some(resp.status().as_u16()),
            elapsed_ms: started.elapsed().as_millis(),
            error: None,
            api_type,
        }),
        Err(e) => Ok(PingResult {
            ok: false,
            url,
            status: None,
            elapsed_ms: started.elapsed().as_millis(),
            error: Some(format!("{:?}", e)),
            api_type,
        }),
    }
}

#[tauri::command]
async fn netease_get(path: String, params: serde_json::Value) -> Result<serde_json::Value, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("client init: {}", e))?;
    let base = get_api_base();

    // Native Netease_url has different route names and envelope shapes. Keep
    // that translation in one module so downloader + frontend share it (D-002).
    if netease_local::is_local_base(&base) {
        return netease_local::adapt_get(&client, &base, &path, &params).await;
    }

    let url = format!("{}{}", base.trim_end_matches('/'), path);

    // Add timestamp + ip
    let mut body = params.as_object().cloned().unwrap_or_default();
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64;
    body.insert("timestamp".to_string(), serde_json::json!(ts));
    let ip = get_or_refresh_ip().await;
    body.insert("ip".to_string(), serde_json::json!(ip));

    let resp = client.post(&url).json(&body).send().await
        .map_err(|e| format!("请求失败: {}", e))?;
    let status = resp.status();
    let text = resp.text().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        let preview: String = text.chars().take(200).collect();
        return Err(format!("API HTTP {}: {}", status.as_u16(), preview));
    }
    serde_json::from_str(&text).map_err(|e| {
        let preview: String = text.chars().take(100).collect();
        format!("JSON parse failed: {} (body: {})", e, preview)
    })
}

#[tauri::command]
async fn netease_artist_avatar(
    song_id: String,
) -> Result<Option<netease_local::ArtistAvatar>, String> {
    let base = get_api_base();
    // The avatar lookup starts with the local /song route, which is only
    // available in the local Netease_url adapter (D-018).
    if !netease_local::is_local_base(&base) {
        return Ok(None);
    }
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| format!("client init: {e}"))?;
    netease_local::artist_avatar_for_song(&client, &base, &song_id).await
}

// Download with ID3 metadata embedding.
// Fetches song info (title/artist/album/cover), downloads audio bytes,
// downloads cover, builds ID3v2.3 tag, and writes [tag + audio] to disk.
#[tauri::command]
async fn netease_download(
    song_id: String,
    quality: String,
    save_path: String,
) -> Result<u64, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;
    // Resolve the stream URL through the same adapter as the frontend. The
    // previous non-public /download shortcut bypassed metadata and returned
    // HTML error pages as if they were audio (D-002).
    let url_data = netease_get("/api/getSongUrl".to_string(), serde_json::json!({
        "id": song_id,
        "level": quality
    })).await?;
    let data = url_data.get("data").ok_or("Missing data field")?;
    let url = data.get("url").and_then(|u| u.as_str())
        .ok_or("Missing audio URL in response")?
        .to_string();
    if url.is_empty() {
        return Err("该歌曲需要 VIP 会员（Cookie）才能下载".into());
    }
    let audio_url = url;

    // Download full audio into memory (for metadata embedding)
    let audio_bytes = client.get(&audio_url).send().await
        .map_err(|e| format!("下载请求失败: {}", e))?
        .bytes().await
        .map_err(|e| format!("读取下载内容失败: {}", e))?;
    if audio_bytes.is_empty() {
        return Err("下载内容为空".into());
    }

    // Fetch song info for tags (title/artist/album/cover)
    let mut title = String::new();
    let mut artist = String::new();
    let mut album = String::new();
    let mut cover_bytes: Vec<u8> = Vec::new();

    if let Ok(info) = netease_get("/api/getSongInfo".to_string(), serde_json::json!({
        "id": song_id
    })).await {
        if let Some(data) = info.get("data") {
            title = data.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string();
            artist = data.get("singer").and_then(|v| v.as_str()).unwrap_or("").to_string();
            album = data.get("album").and_then(|v| v.as_str()).unwrap_or("").to_string();
            if let Some(picimg) = data.get("picimg").and_then(|v| v.as_str()) {
                if let Ok(resp) = client.get(picimg).send().await {
                    if let Ok(b) = resp.bytes().await {
                        cover_bytes = b.to_vec();
                    }
                }
            }
        }
    }

    // Ensure parent dir exists
    if let Some(parent) = std::path::Path::new(&save_path).parent() {
        let _ = std::fs::create_dir_all(parent);
    }

    // If no metadata to write, just dump raw audio and be done
    if title.is_empty() && artist.is_empty() && album.is_empty() && cover_bytes.is_empty() {
        let mut file = std::fs::File::create(&save_path)
            .map_err(|e| format!("create file failed: {}", e))?;
        use std::io::Write;
        file.write_all(&audio_bytes).map_err(|e| e.to_string())?;
        return Ok(audio_bytes.len() as u64);
    }

    // Write raw audio to a temp file with the SAME extension as save_path
    // (lofty probes by extension + magic bytes; mismatched extensions cause
    // it to misidentify the format and skip writing metadata).
    let tmp_ext = std::path::Path::new(&save_path)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("mp3");
    let tmp_stem = save_path.trim_end_matches(&format!(".{}", tmp_ext));
    let tmp_path = format!("{}.{}.trackbox-tmp", tmp_stem, tmp_ext);
    {
        let mut tmp_file = std::fs::File::create(&tmp_path)
            .map_err(|e| format!("create tmp file failed: {}", e))?;
        use std::io::Write;
        tmp_file.write_all(&audio_bytes).map_err(|e| e.to_string())?;
    }

    // Detect format and use the right tool:
    // - MP3 → id3 crate (more reliable for ID3v2)
    // - FLAC/OGG/MP4 → lofty (Vorbis comments etc.)
    let is_mp3 = save_path.to_lowercase().ends_with(".mp3");

    let write_result: Result<bool, String> = (|| {
        if is_mp3 {
            // MP3: build ID3v2.3 tag bytes, prepend to raw audio, write final
            use id3::TagLike;
            let mut tag = id3::Tag::new();
            // Preserve existing NetEase tags first
            if let Ok(existing) = id3::Tag::read_from_path(&tmp_path) {
                tag = existing;
            }
            if !title.is_empty() { tag.set_title(title.clone()); }
            if !artist.is_empty() { tag.set_artist(artist.clone()); }
            if !album.is_empty() { tag.set_album(album.clone()); }
            if !cover_bytes.is_empty() {
                tag.add_frame(id3::Frame::with_content(
                    "APIC",
                    id3::Content::Picture(id3::frame::Picture {
                        mime_type: "image/jpeg".to_string(),
                        picture_type: id3::frame::PictureType::CoverFront,
                        description: String::new(),
                        data: cover_bytes,
                    }),
                ));
            }
            let mut tag_bytes: Vec<u8> = Vec::new();
            tag.write_to(&mut tag_bytes, id3::Version::Id3v24)
                .map_err(|e| format!("id3 encode failed: {}", e))?;
            // Write [tag bytes][audio bytes] to final path
            if let Some(parent) = std::path::Path::new(&save_path).parent() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut out = std::fs::File::create(&save_path)
                .map_err(|e| format!("create failed: {}", e))?;
            use std::io::Write;
            out.write_all(&tag_bytes).map_err(|e| e.to_string())?;
            out.write_all(&audio_bytes).map_err(|e| e.to_string())?;
            eprintln!("[BGMtag] id3: wrote MP3 ({} tag + {} audio bytes)", tag_bytes.len(), audio_bytes.len());
            Ok(true)
        } else {
            // Use lofty for FLAC / OGG / MP4 etc.
            use lofty::file::AudioFile;
            use lofty::file::TaggedFileExt;
            use lofty::tag::Accessor;
            let mut tagged_file = lofty::probe::Probe::open(&tmp_path)
                .map_err(|e| format!("probe failed: {}", e))?
                .read()
                .map_err(|e| format!("read failed: {}", e))?;

            let tag = match tagged_file.primary_tag_mut() {
                Some(t) => t,
                None => {
                    tagged_file.insert_tag(lofty::tag::Tag::new(lofty::tag::TagType::VorbisComments));
                    tagged_file.primary_tag_mut().unwrap()
                }
            };
            if !title.is_empty() { tag.set_title(title.clone()); }
            if !artist.is_empty() { tag.set_artist(artist.clone()); }
            if !album.is_empty() { tag.set_album(album.clone()); }
            if !cover_bytes.is_empty() {
                let is_png = cover_bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47]);
                let mime = if is_png {
                    lofty::picture::MimeType::Png
                } else {
                    lofty::picture::MimeType::Jpeg
                };
                let pic = lofty::picture::Picture::unchecked(cover_bytes.clone())
                    .pic_type(lofty::picture::PictureType::CoverFront)
                    .mime_type(mime)
                    .build();
                tag.push_picture(pic);
            }
            tagged_file.save_to_path(&save_path, lofty::config::WriteOptions::default())
                .map_err(|e| format!("save metadata failed: {}", e))?;
            eprintln!("[BGMtag] lofty: wrote metadata");
            Ok(true)
        }
    })();

    // Clean up tmp
    let _ = std::fs::remove_file(&tmp_path);

    // If lofty failed (format not supported by lofty, file corrupt, etc.),
    // fall back to writing raw audio bytes to the final path so user gets a
    // working file even without embedded metadata.
    if write_result.is_err() {
        eprintln!("lofty metadata write failed: {}. Falling back to raw audio.", write_result.as_ref().err().unwrap());
        if let Some(parent) = std::path::Path::new(&save_path).parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let mut file = std::fs::File::create(&save_path)
            .map_err(|e| format!("create file failed: {}", e))?;
        use std::io::Write;
        file.write_all(&audio_bytes).map_err(|e| e.to_string())?;
    }

    let metadata = std::fs::metadata(&save_path)
        .map_err(|e| format!("stat failed: {}", e))?;
    Ok(metadata.len())
}


// Export selected songs as real Excel (.xlsx) file
#[tauri::command]
fn export_xlsx(rows: Vec<serde_json::Value>, save_path: String) -> Result<u64, String> {
    use rust_xlsxwriter::{Format, FormatAlign, Workbook};
    let mut wb = Workbook::new();
    let mut sheet = wb.add_worksheet();
    sheet.set_name("BGMtag");

    // Headers
    let headers = ["歌名", "艺人", "专辑", "时长(秒)", "语言", "场景", "结构", "高潮(秒)", "网易云ID", "VIP", "备注", "自定义标签"];
    let header_fmt = Format::new().set_bold().set_background_color("#FF3B30").set_font_color("#FFFFFF").set_align(FormatAlign::Center);
    for (i, h) in headers.iter().enumerate() {
        sheet.write_with_format(0, i as u16, *h, &header_fmt).map_err(|e| format!("write header: {}", e))?;
    }

    // Data rows
    for (row_idx, row) in rows.iter().enumerate() {
        let get = |k: &str| row.get(k).and_then(|v| v.as_str()).unwrap_or("").to_string();
        let get_arr = |k: &str| row.get(k).and_then(|v| v.as_array()).map(|a| a.iter().filter_map(|x| x.as_str()).collect::<Vec<_>>().join("; ")).merge_or_default();
        let get_num = |k: &str| row.get(k).and_then(|v| v.as_f64()).unwrap_or(0.0);

        let row_num = (row_idx + 1) as u32;
        sheet.write(row_num, 0, get("name")).map_err(|e| e.to_string())?;
        sheet.write(row_num, 1, get("artist")).map_err(|e| e.to_string())?;
        sheet.write(row_num, 2, get("album")).map_err(|e| e.to_string())?;
        sheet.write_number(row_num, 3, get_num("durationSec")).map_err(|e| e.to_string())?;
        sheet.write(row_num, 4, get("language")).map_err(|e| e.to_string())?;
        sheet.write(row_num, 5, get_arr("scenes")).map_err(|e| e.to_string())?;
        sheet.write(row_num, 6, get_arr("structureTags")).map_err(|e| e.to_string())?;
        sheet.write_number(row_num, 7, get_num("climaxTimeSec")).map_err(|e| e.to_string())?;
        sheet.write(row_num, 8, get("neteaseSongId")).map_err(|e| e.to_string())?;
        sheet.write(row_num, 9, get("vip")).map_err(|e| e.to_string())?;
        sheet.write(row_num, 10, get("notes")).map_err(|e| e.to_string())?;
        sheet.write(row_num, 11, get_arr("customTags")).map_err(|e| e.to_string())?;
    }

    // Column widths
    sheet.set_column_width(0, 30.0).map_err(|e| e.to_string())?; // name
    sheet.set_column_width(1, 22.0).map_err(|e| e.to_string())?; // artist
    sheet.set_column_width(2, 22.0).map_err(|e| e.to_string())?; // album
    sheet.set_column_width(5, 30.0).map_err(|e| e.to_string())?; // scenes
    sheet.set_column_width(11, 30.0).map_err(|e| e.to_string())?; // custom tags

    // Freeze top row
    sheet.set_freeze_panes(1, 0).map_err(|e| e.to_string())?;

    if let Some(parent) = std::path::Path::new(&save_path).parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    wb.save(&save_path).map_err(|e| format!("save xlsx: {}", e))?;

    let metadata = std::fs::metadata(&save_path).map_err(|e| e.to_string())?;
    Ok(metadata.len())
}

// Helper trait for default merging
trait OrDefault { fn merge_or_default(self) -> String; }
impl OrDefault for Option<String> {
    fn merge_or_default(self) -> String { self.unwrap_or_default() }
}

#[tauri::command]
fn api_base_url() -> String {
    get_api_base()
}

#[tauri::command]
fn set_api_base(url: String) -> String {
    let trimmed = url.trim().trim_end_matches('/').to_string();
    let mut guard = RUNTIME_API_BASE.lock().unwrap();
    if trimmed.is_empty() {
        *guard = None; // clear override → fall back to env / default
    } else {
        *guard = Some(trimmed.clone());
    }
    // Invalidate IP cache so the next call re-resolves
    if let Ok(mut ip_guard) = CACHED_IP.lock() {
        *ip_guard = None;
    }
    trimmed
}

#[tauri::command]
fn api_fallback_urls() -> Vec<String> {
    vec![
        "http://localhost:5001".to_string(),
        "http://localhost:5000".to_string(),
        "http://localhost:3000".to_string(),
    ]
}


#[derive(serde::Serialize)]
struct AudioMetadata {
    title: String,
    artist: String,
    album: String,
    duration_sec: u64,
    cover_data_url: Option<String>,
}

// =============================================================
// Read audio metadata via lofty (supports MP3/FLAC/MP4/OGG/WAV)
// Used for drag-and-drop QuickAdd flow.
// =============================================================
#[tauri::command]
fn read_audio_metadata(path: String) -> Result<AudioMetadata, String> {
    use lofty::file::AudioFile;
    use lofty::file::TaggedFileExt;
    use lofty::tag::Accessor;

    let tagged_file = lofty::probe::Probe::open(&path)
        .map_err(|e| format!("probe failed: {}", e))?
        .read()
        .map_err(|e| format!("read failed: {}", e))?;

    let props = tagged_file.properties();
    let duration_sec = props.duration().as_secs();

    let (title, artist, album) = match tagged_file.primary_tag() {
        Some(tag) => (
            tag.title().map(|c| c.into_owned()).unwrap_or_default(),
            tag.artist().map(|c| c.into_owned()).unwrap_or_default(),
            tag.album().map(|c| c.into_owned()).unwrap_or_default(),
        ),
        None => (String::new(), String::new(), String::new()),
    };

    let cover_data_url = tagged_file.primary_tag().and_then(|tag| {
        tag.pictures().first().map(|pic| {
            let b64 = base64_encode(&pic.data());
            let mime = match pic.mime_type() {
                Some(lofty::picture::MimeType::Jpeg) => "image/jpeg",
                Some(lofty::picture::MimeType::Png) => "image/png",
                Some(lofty::picture::MimeType::Bmp) => "image/bmp",
                Some(lofty::picture::MimeType::Gif) => "image/gif",
                Some(lofty::picture::MimeType::Tiff) => "image/tiff",
                _ => "image/jpeg",
            };
            format!("data:{};base64,{}", mime, b64)
        })
    });

    Ok(AudioMetadata {
        title,
        artist,
        album,
        duration_sec,
        cover_data_url,
    })
}

// Tiny std-only base64 encoder (avoid pulling base64 crate)
fn base64_encode(data: &[u8]) -> String {
    const ALPHABET: &[u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity((data.len() + 2) / 3 * 4);
    let mut i = 0;
    while i + 3 <= data.len() {
        let b0 = data[i];
        let b1 = data[i + 1];
        let b2 = data[i + 2];
        out.push(ALPHABET[(b0 >> 2) as usize] as char);
        out.push(ALPHABET[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        out.push(ALPHABET[(((b1 & 0x0F) << 2) | (b2 >> 6)) as usize] as char);
        out.push(ALPHABET[(b2 & 0x3F) as usize] as char);
        i += 3;
    }
    let rem = data.len() - i;
    if rem == 1 {
        let b0 = data[i];
        out.push(ALPHABET[(b0 >> 2) as usize] as char);
        out.push(ALPHABET[((b0 & 0x03) << 4) as usize] as char);
        out.push('=');
        out.push('=');
    } else if rem == 2 {
        let b0 = data[i];
        let b1 = data[i + 1];
        out.push(ALPHABET[(b0 >> 2) as usize] as char);
        out.push(ALPHABET[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        out.push(ALPHABET[((b1 & 0x0F) << 2) as usize] as char);
        out.push('=');
    }
    out
}

// =============================================================
// Data persistence
// =============================================================

#[tauri::command]
fn load_data(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let path = data_path(&app)?;
    if !path.exists() {
        return Ok(serde_json::json!({
            "songs": [], "scenes": [], "languages": [
                { "key": "CN", "label": "中文" },
                { "key": "EN", "label": "英文" }
            ], "theme": "system", "version": 2
        }));
    }
    let content = fs::read_to_string(&path).map_err(|e| e.to_string())?;
    serde_json::from_str(&content).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_data(app: tauri::AppHandle, data: serde_json::Value) -> Result<(), String> {
    let path = data_path(&app)?;
    let content = serde_json::to_string_pretty(&data).map_err(|e| e.to_string())?;
    fs::write(&path, content).map_err(|e| e.to_string())
}

#[tauri::command]
fn data_location(app: tauri::AppHandle) -> Result<String, String> {
    let path = data_path(&app)?;
    Ok(path.to_string_lossy().to_string())
}

fn data_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| format!("app_data_dir: {}", e))?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("songs.json"))
}

#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! BGMtag is running.", name)
}

// =============================================================
// App entry
// =============================================================

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
            greet,
            load_data,
            save_data,
            data_location,
            netease_get,
            netease_ping,
            netease_artist_avatar,
            netease_download,
            api_base_url,
            set_api_base,
            export_xlsx,
            api_fallback_urls,
            read_audio_metadata,
        ])
        .run(tauri::generate_context!())
        .expect("error while running BGMtag");
}

#[cfg(test)]
mod live_local_api_tests {
    use super::*;
    use id3::TagLike;

    /// Opt-in end-to-end check against the user's local Netease_url on :5001.
    /// Run with: cargo test --manifest-path src-tauri/Cargo.toml --lib live_local -- --ignored --nocapture
    #[test]
    #[ignore = "requires local Netease_url on 127.0.0.1:5001 with a valid login cookie"]
    fn live_local_adapter_and_download() {
        tauri::async_runtime::block_on(async {
            let ping = netease_ping().await.expect("ping should return a result");
            assert!(ping.ok, "local /health should be reachable: {:?}", ping.error);
            assert_eq!(ping.api_type, "local");

            let song = netease_get(
                "/api/getSongInfo".to_string(),
                serde_json::json!({"id": "347230"}),
            )
            .await
            .expect("song detail");
            assert_eq!(song["code"], 200);
            assert_eq!(song["data"]["name"], "海阔天空");
            assert_eq!(song["data"]["singer"], "Beyond");
            assert_eq!(song["data"]["duration"], 326);
            assert!(song["data"]["picimg"].as_str().unwrap_or("").starts_with("http"));

            let lyric = netease_get(
                "/api/getSongLyric".to_string(),
                serde_json::json!({"id": "347230"}),
            )
            .await
            .expect("lyrics");
            assert_eq!(lyric["code"], 200);
            assert!(lyric["data"]["lrc"]["lyric"]
                .as_str()
                .unwrap_or("")
                .contains("今天我"));

            let url = netease_get(
                "/api/getSongUrl".to_string(),
                serde_json::json!({"id": "347230", "level": "standard"}),
            )
            .await
            .expect("song url");
            assert_eq!(url["code"], 200);
            assert!(url["data"]["url"].as_str().unwrap_or("").starts_with("http"));

            let search = netease_get(
                "/api/search".to_string(),
                serde_json::json!({"keyword": "海阔天空 Beyond", "limit": 3}),
            )
            .await
            .expect("search");
            let found = &search["data"]["songs"][0];
            assert_eq!(found["singer"], "Beyond");
            assert!(found["duration"].as_u64().unwrap_or(0) > 0);

            let album = netease_get(
                "/api/getAlbum".to_string(),
                serde_json::json!({"id": "32311"}),
            )
            .await
            .expect("album");
            assert_eq!(album["data"]["songs"].as_array().map(Vec::len), Some(9));
            assert_eq!(album["data"]["creator"]["nickname"], "张悬");
            assert!(album["data"]["songs"][0]["duration"].as_u64().unwrap_or(0) > 0);

            let playlist = netease_get(
                "/api/playlist_trackall".to_string(),
                serde_json::json!({"id": "3778678"}),
            )
            .await
            .expect("playlist");
            assert_eq!(playlist["data"]["songs"].as_array().map(Vec::len), Some(200));
            assert_eq!(playlist["data"]["creator"]["nickname"], "网易云音乐");
            assert!(playlist["data"]["songs"][0]["duration"].as_u64().unwrap_or(0) > 0);

            let save_path = "/tmp/trackbox_live_test_347230.mp3".to_string();
            let _ = std::fs::remove_file(&save_path);
            let bytes = netease_download(
                "347230".to_string(),
                "standard".to_string(),
                save_path.clone(),
            )
            .await
            .expect("local download should succeed");
            assert!(bytes > 100_000, "unexpectedly small audio: {bytes} bytes");
            let tag = id3::Tag::read_from_path(&save_path).expect("ID3 tag should be written");
            assert_eq!(tag.title().as_deref(), Some("海阔天空"));
            assert_eq!(tag.artist().as_deref(), Some("Beyond"));
            assert!(tag.pictures().next().is_some(), "cover should be embedded");
            let _ = std::fs::remove_file(&save_path);
            println!("LIVE_LOCAL_OK mp3_bytes={bytes}");
        });
    }

    #[test]
    #[ignore = "requires local Netease_url and access to music.163.com"]
    fn live_local_artist_avatar() {
        tauri::async_runtime::block_on(async {
            let avatar = netease_artist_avatar("347230".to_string())
                .await
                .expect("avatar lookup should not fail")
                .expect("Beyond should have a primary artist avatar");
            assert_eq!(avatar.name, "Beyond");
            assert!(avatar.artist_id > 0);
            assert!(
                avatar.avatar_url.starts_with("https://"),
                "unexpected avatar URL: {}",
                avatar.avatar_url
            );
            println!(
                "LIVE_ARTIST_AVATAR_OK id={} name={} url={}",
                avatar.artist_id, avatar.name, avatar.avatar_url
            );
        });
    }
}
