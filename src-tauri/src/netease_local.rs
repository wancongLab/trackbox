//! Compatibility adapter for a local Suxiaoqinx/Netease_url service.
//!
//! Trackbox's frontend and downloader speak the hosted API's `/api/*` dialect,
//! while Netease_url exposes `/song`, `/search`, `/playlist`, `/album` with a
//! different envelope. Keeping the translation here means both API styles stay
//! available without changing the user's library data (decision D-002).

use serde_json::{json, Map, Value};
use serde::Serialize;
use futures_util::future::join_all;

/// Must match `DEFAULT_LOCAL_API` in `src/lib/apiConfig.ts`.
pub const DEFAULT_LOCAL_API: &str = "http://127.0.0.1:5001";

/// A primary-artist avatar resolved from a local song's `ar[0].id`.
///
/// Netease_url's `/song` response exposes artist ids but no avatar URLs. We
/// keep the local service as the source of the artist identity, then ask
/// Netease's public artist-detail route for the image (D-018).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistAvatar {
    pub artist_id: u64,
    pub name: String,
    pub avatar_url: String,
}

pub fn is_local_base(base: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(base.trim()) else {
        return false;
    };
    if !matches!(url.scheme(), "http" | "https") {
        return false;
    }
    matches!(
        url.host_str(),
        Some("localhost") | Some("127.0.0.1") | Some("[::1]") | Some("::1")
    )
}

/// Call a native Netease_url route. Transport failures become actionable
/// Chinese errors; business failures are returned as an `{code,message,data}`
/// envelope so `extractData` in the frontend can surface them uniformly.
async fn native_data(
    client: &reqwest::Client,
    base: &str,
    route: &str,
    body: Value,
) -> Result<Result<Value, Value>, String> {
    let url = format!("{}{}", base.trim_end_matches('/'), route);
    let resp = client
        .post(&url)
        .json(&body)
        .send()
        .await
        .map_err(|e| {
            format!(
                "无法连接本地网易云服务 {url}：请先在终端启动 Netease_url（默认端口 5001）。原始错误: {e}"
            )
        })?;
    let http = resp.status();
    let text = resp
        .text()
        .await
        .map_err(|e| format!("读取本地网易云服务响应失败: {e}"))?;
    let value: Value = serde_json::from_str(&text).map_err(|_| {
        format!(
            "本地网易云服务返回了非 JSON 内容（HTTP {}）: {}",
            http.as_u16(),
            text.chars().take(160).collect::<String>()
        )
    })?;

    let code = value
        .get("status")
        .and_then(Value::as_u64)
        .unwrap_or(http.as_u16() as u64);
    let success = value
        .get("success")
        .and_then(Value::as_bool)
        .unwrap_or(http.is_success());
    if !success || code != 200 {
        let message = value
            .get("message")
            .and_then(Value::as_str)
            .unwrap_or("本地网易云服务请求失败")
            .to_string();
        return Ok(Err(json!({
            "code": code,
            "message": message,
            "data": Value::Null
        })));
    }
    Ok(Ok(value.get("data").cloned().unwrap_or(Value::Null)))
}

fn non_empty_str<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    value
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

fn artists_string(raw: &Value) -> String {
    if let Some(s) = non_empty_str(raw, "singer") {
        return s.to_string();
    }
    if let Some(artists) = raw.get("ar").and_then(Value::as_array) {
        let names = artists
            .iter()
            .filter_map(|a| non_empty_str(a, "name"))
            .collect::<Vec<_>>()
            .join(" / ");
        if !names.is_empty() {
            return names;
        }
    }
    for key in ["artists", "ar_name"] {
        if let Some(s) = non_empty_str(raw, key) {
            return s.to_string();
        }
        if let Some(items) = raw.get(key).and_then(Value::as_array) {
            let names = items
                .iter()
                .filter_map(|a| {
                    a.as_str()
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .or_else(|| non_empty_str(a, "name"))
                })
                .collect::<Vec<_>>()
                .join(" / ");
            if !names.is_empty() {
                return names;
            }
        }
    }
    String::new()
}

fn album_string(raw: &Value) -> String {
    for key in ["album", "al_name"] {
        if let Some(s) = non_empty_str(raw, key) {
            return s.to_string();
        }
    }
    for key in ["al", "album"] {
        if let Some(s) = raw.get(key).and_then(|v| non_empty_str(v, "name")) {
            return s.to_string();
        }
    }
    String::new()
}

fn cover_string(raw: &Value) -> String {
    for key in ["picimg", "picUrl", "al_pic_url"] {
        if let Some(s) = non_empty_str(raw, key) {
            return s.to_string();
        }
    }
    for key in ["al", "album"] {
        if let Some(s) = raw.get(key).and_then(|v| non_empty_str(v, "picUrl")) {
            return s.to_string();
        }
    }
    String::new()
}

fn duration_seconds(raw: &Value) -> u64 {
    if let Some(dt) = raw.get("dt").and_then(Value::as_u64) {
        return dt / 1000;
    }
    match raw.get("duration") {
        Some(Value::Number(n)) => n
            .as_f64()
            .map(|x| if x > 10000.0 { (x / 1000.0) as u64 } else { x as u64 })
            .unwrap_or(0),
        Some(Value::String(s)) => {
            let parts = s.split(':').filter_map(|p| p.trim().parse::<u64>().ok()).collect::<Vec<_>>();
            match parts.as_slice() {
                [m, s] => m * 60 + s,
                [h, m, s] => h * 3600 + m * 60 + s,
                _ => s.parse::<u64>().map(|x| if x > 10000 { x / 1000 } else { x }).unwrap_or(0),
            }
        }
        _ => 0,
    }
}

/// Reduce a native `/song?type=name` item or a simplified list item to the
/// compact shape Trackbox's `normalizeSong` already understands.
fn canonical_song(raw: &Value) -> Value {
    let mut out = Map::new();
    out.insert("id".into(), raw.get("id").cloned().unwrap_or(Value::Null));
    out.insert(
        "name".into(),
        raw.get("name").cloned().unwrap_or_else(|| Value::String(String::new())),
    );
    out.insert("singer".into(), Value::String(artists_string(raw)));
    out.insert("album".into(), Value::String(album_string(raw)));
    let cover = cover_string(raw);
    if !cover.is_empty() {
        out.insert("picimg".into(), Value::String(cover));
    }
    let duration = duration_seconds(raw);
    if duration > 0 {
        out.insert("duration".into(), json!(duration));
    }
    // SongArtwork needs both IDs for the clickable artist/album pages. The
    // canonical shape keeps the display strings, so retain numeric IDs too.
    if let Some((id, _)) = primary_artist(raw) {
        out.insert("artist_id".into(), json!(id));
    }
    if let Some(id) = raw
        .get("al")
        .or_else(|| raw.get("album"))
        .and_then(|album| album.get("id"))
        .and_then(numeric_id)
    {
        out.insert("album_id".into(), json!(id));
    }
    // Netease `fee == 1` is VIP-only; `fee == 0` is free. Preserve an explicit
    // `free` field when the upstream already supplies one.
    if let Some(free) = raw.get("free") {
        out.insert("free".into(), free.clone());
    } else if let Some(fee) = raw.get("fee").and_then(Value::as_i64) {
        out.insert("free".into(), json!(fee != 1));
    }
    Value::Object(out)
}

fn numeric_id(value: &Value) -> Option<u64> {
    value
        .as_u64()
        .or_else(|| value.as_str().and_then(|id| id.parse::<u64>().ok()))
}

/// Return the first artist's id/name from Netease's raw song payload. The
/// first artist is the primary display artist and matches the leading name
/// Trackbox shows in the editor.
fn primary_artist(raw: &Value) -> Option<(u64, String)> {
    let artists = raw
        .get("ar")
        .or_else(|| raw.get("artists"))
        .and_then(Value::as_array)?;
    let first = artists.first()?;
    let id = numeric_id(first.get("id")?)?;
    let name = non_empty_str(first, "name").unwrap_or("").to_string();
    Some((id, name))
}

fn parse_artist_avatar(
    response: &Value,
    fallback_id: u64,
    fallback_name: &str,
) -> Option<ArtistAvatar> {
    // The public endpoint wraps the artist in `artist`; tolerate a bare
    // artist object too so a schema change does not force a hard failure.
    let artist = response.get("artist").unwrap_or(response);
    let id = artist
        .get("id")
        .and_then(numeric_id)
        .unwrap_or(fallback_id);
    let name = non_empty_str(artist, "name")
        .unwrap_or(fallback_name)
        .to_string();
    let avatar_url = ["img1v1Url", "avatar", "picUrl"]
        .into_iter()
        .find_map(|key| non_empty_str(artist, key))
        .map(|url| {
            if url.starts_with("//") {
                format!("https:{url}")
            } else {
                url.to_string()
            }
        })?;
    Some(ArtistAvatar {
        artist_id: id,
        name,
        avatar_url,
    })
}

/// Resolve a song's primary-artist avatar by combining:
/// 1. local Netease_url `/song` → primary artist id (the only local source),
/// 2. public Netease artist detail → img1v1Url (fallback: picUrl).
///
/// Missing artist ids or images return `None`; transport failures bubble up
/// so the editor can quietly hide the optional avatar without blocking edits.
pub async fn artist_avatar_for_song(
    client: &reqwest::Client,
    base: &str,
    song_id: &str,
) -> Result<Option<ArtistAvatar>, String> {
    let data = match native_data(
        client,
        base,
        "/song",
        json!({"id": song_id, "type": "name"}),
    )
    .await?
    {
        Ok(data) => data,
        Err(_) => return Ok(None),
    };
    let Some(raw_song) = data
        .get("songs")
        .and_then(Value::as_array)
        .and_then(|songs| songs.first())
    else {
        return Ok(None);
    };
    let Some((id, name)) = primary_artist(raw_song) else {
        return Ok(None);
    };

    let url = format!("https://music.163.com/api/artist/{id}");
    let response = client
        .get(url)
        .header(
            reqwest::header::USER_AGENT,
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
        )
        .header(reqwest::header::REFERER, "https://music.163.com/")
        .send()
        .await
        .map_err(|e| format!("请求网易云歌手头像失败: {e}"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("网易云歌手头像接口 HTTP {}", status.as_u16()));
    }
    let payload: Value = response
        .json()
        .await
        .map_err(|e| format!("网易云歌手头像响应无效: {e}"))?;
    if let Some(code) = payload.get("code").and_then(Value::as_i64) {
        if code != 200 {
            return Err(format!("网易云歌手头像接口返回 code {code}"));
        }
    }
    Ok(parse_artist_avatar(&payload, id, &name))
}

async fn song_detail(
    client: &reqwest::Client,
    base: &str,
    id: &Value,
) -> Result<Result<Value, Value>, String> {
    let data = match native_data(
        client,
        base,
        "/song",
        json!({"id": id, "type": "name"}),
    )
    .await?
    {
        Ok(d) => d,
        Err(e) => return Ok(Err(e)),
    };
    let Some(first) = data
        .get("songs")
        .and_then(Value::as_array)
        .and_then(|songs| songs.first())
    else {
        return Ok(Err(json!({
            "code": 404,
            "message": "未找到该歌曲，可能已下架或 ID 无效",
            "data": Value::Null
        })));
    };
    Ok(Ok(canonical_song(first)))
}

/// Netease_url's list/search responses intentionally omit duration, album id,
/// etc. Fetch details in small bounded batches, falling back to the list item
/// when an individual lookup fails so one unavailable track cannot fail an
/// entire playlist import. Six at a time kept the local service responsive in
/// the 12-track benchmark (0.40 s wall time; D-002).
async fn enrich_songs(
    client: &reqwest::Client,
    base: &str,
    songs: Vec<Value>,
) -> Vec<Value> {
    let mut out = Vec::with_capacity(songs.len());
    for chunk in songs.chunks(6) {
        let jobs = chunk.iter().map(|song| async move {
            if song
                .get("duration")
                .and_then(Value::as_u64)
                .unwrap_or(0)
                > 0
            {
                return song.clone();
            }
            let id = song.get("id").cloned().unwrap_or(Value::Null);
            match song_detail(client, base, &id).await {
                Ok(Ok(detail)) => detail,
                _ => song.clone(),
            }
        });
        out.extend(join_all(jobs).await);
    }
    out
}

/// Translate one Trackbox `/api/*` GET-style POST into native Netease_url calls.
pub async fn adapt_get(
    client: &reqwest::Client,
    base: &str,
    path: &str,
    params: &Value,
) -> Result<Value, String> {
    let path = path.trim_end_matches('/');
    let params = params.as_object().cloned().unwrap_or_default();
    let id = params.get("id").cloned().unwrap_or(Value::Null);

    match path {
        "/api/getSongInfo" => {
            let data = song_detail(client, base, &id).await?;
            Ok(match data {
                Ok(song) => json!({"code": 200, "message": "获取歌曲信息成功", "data": song}),
                Err(error) => error,
            })
        }
        "/api/getSongLyric" => {
            let data = native_data(
                client,
                base,
                "/song",
                json!({"id": id, "type": "lyric"}),
            )
            .await?;
            Ok(match data {
                Ok(lyric) => json!({"code": 200, "message": "获取歌词成功", "data": lyric}),
                Err(error) => error,
            })
        }
        "/api/getSongUrl" => {
            let level = params
                .get("level")
                .and_then(Value::as_str)
                .unwrap_or("lossless");
            let data = native_data(
                client,
                base,
                "/song",
                json!({"id": id, "type": "url", "level": level}),
            )
            .await?;
            Ok(match data {
                Ok(url) => json!({"code": 200, "message": "获取歌曲URL成功", "data": url}),
                Err(error) => error,
            })
        }
        "/api/search" | "/search" => {
            let keyword = params
                .get("keyword")
                .or_else(|| params.get("keywords"))
                .and_then(Value::as_str)
                .unwrap_or("");
            let limit = params.get("limit").and_then(Value::as_u64).unwrap_or(30);
            let data = native_data(
                client,
                base,
                "/search",
                json!({"keyword": keyword, "limit": limit}),
            )
            .await?;
            Ok(match data {
                Ok(items) => {
                    let songs = items
                        .as_array()
                        .map(|arr| arr.iter().map(canonical_song).collect::<Vec<_>>())
                        .unwrap_or_default();
                    let songs = enrich_songs(client, base, songs).await;
                    json!({
                        "code": 200,
                        "message": "搜索完成",
                        "data": {"songs": songs, "songCount": songs.len()}
                    })
                }
                Err(error) => error,
            })
        }
        "/api/playlist_trackall" | "/playlist" => {
            let data = native_data(client, base, "/playlist", json!({"id": id})).await?;
            Ok(match data {
                Ok(payload) => {
                    let playlist = payload.get("playlist").cloned().unwrap_or(payload);
                    let songs = playlist
                        .get("tracks")
                        .and_then(Value::as_array)
                        .map(|items| items.iter().map(canonical_song).collect::<Vec<_>>())
                        .unwrap_or_default();
                    let songs = enrich_songs(client, base, songs).await;
                    let creator = match playlist.get("creator") {
                        Some(Value::String(name)) => json!({"nickname": name}),
                        Some(Value::Object(obj)) => Value::Object(obj.clone()),
                        _ => json!({"nickname": ""}),
                    };
                    json!({
                        "code": 200,
                        "message": "获取歌单详情成功",
                        "data": {
                            "id": playlist.get("id").cloned().unwrap_or(Value::Null),
                            "name": playlist.get("name").cloned().unwrap_or(Value::Null),
                            "coverImgUrl": playlist.get("coverImgUrl").cloned().unwrap_or(Value::Null),
                            "songCount": playlist.get("trackCount").cloned().unwrap_or_else(|| json!(songs.len())),
                            "creator": creator,
                            "songs": songs
                        }
                    })
                }
                Err(error) => error,
            })
        }
        "/api/getAlbum" | "/album" => {
            let data = native_data(client, base, "/album", json!({"id": id})).await?;
            Ok(match data {
                Ok(payload) => {
                    let album = payload.get("album").cloned().unwrap_or(payload);
                    let songs = album
                        .get("songs")
                        .and_then(Value::as_array)
                        .map(|items| items.iter().map(canonical_song).collect::<Vec<_>>())
                        .unwrap_or_default();
                    let songs = enrich_songs(client, base, songs).await;
                    let artist = album
                        .get("artist")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    json!({
                        "code": 200,
                        "message": "获取专辑详情成功",
                        "data": {
                            "id": album.get("id").cloned().unwrap_or(Value::Null),
                            "name": album.get("name").cloned().unwrap_or(Value::Null),
                            "picimg": album.get("coverImgUrl").cloned().unwrap_or(Value::Null),
                            "songCount": songs.len(),
                            "creator": {"nickname": artist},
                            "songs": songs
                        }
                    })
                }
                Err(error) => error,
            })
        }
        _ => Ok(json!({
            "code": 404,
            "message": format!("本地服务适配层不支持接口: {path}"),
            "data": Value::Null
        })),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identifies_loopback_hosts_only() {
        assert!(is_local_base("http://127.0.0.1:5001"));
        assert!(is_local_base("http://localhost:5000/"));
        assert!(is_local_base("http://[::1]:5001"));
        assert!(!is_local_base("https://nextmusic.toubiec.cn"));
        assert!(!is_local_base("http://127.0.0.1.example.com:5001"));
        assert!(!is_local_base("not a url"));
    }

    #[test]
    fn canonicalizes_native_detail_and_simplified_track() {
        let native = json!({
            "id": 347230,
            "name": "海阔天空",
            "ar": [{"id": 11127, "name": "Beyond"}],
            "al": {"id": 34209, "name": "海阔天空", "picUrl": "https://p2.music.126.net/x.jpg"},
            "dt": 326000,
            "fee": 1
        });
        let c = canonical_song(&native);
        assert_eq!(c["name"], "海阔天空");
        assert_eq!(c["singer"], "Beyond");
        assert_eq!(c["album"], "海阔天空");
        assert_eq!(c["duration"], 326);
        assert_eq!(c["free"], false);
        assert_eq!(c["picimg"], "https://p2.music.126.net/x.jpg");
        assert_eq!(c["artist_id"], 11127);
        assert_eq!(c["album_id"], 34209);

        let simplified = json!({
            "id": 1357375695,
            "name": "海阔天空",
            "artists": "Beyond",
            "album": "华纳廿三周年纪念精选系列",
            "picUrl": "http://p2.music.126.net/y.jpg"
        });
        let c = canonical_song(&simplified);
        assert_eq!(c["singer"], "Beyond");
        assert_eq!(c["album"], "华纳廿三周年纪念精选系列");
        assert_eq!(c["picimg"], "http://p2.music.126.net/y.jpg");
        assert!(c.get("artist_id").is_none());
        assert!(c.get("album_id").is_none());
    }

    #[test]
    fn extracts_primary_artist_from_native_song() {
        let native = json!({
            "ar": [
                {"id": 35396800, "name": "象乐队"},
                {"id": "123", "name": "另一位"}
            ]
        });
        assert_eq!(primary_artist(&native), Some((35396800, "象乐队".to_string())));
        assert_eq!(primary_artist(&json!({"ar": []})), None);
    }

    #[test]
    fn parses_artist_avatar_with_preferred_image_and_fallback() {
        let payload = json!({
            "code": 200,
            "artist": {
                "id": 35396800,
                "name": "象乐队",
                "img1v1Url": "//p2.music.126.net/avatar.jpg",
                "picUrl": "https://p2.music.126.net/photo.jpg"
            }
        });
        let avatar = parse_artist_avatar(&payload, 1, "fallback").unwrap();
        assert_eq!(avatar.artist_id, 35396800);
        assert_eq!(avatar.name, "象乐队");
        assert_eq!(avatar.avatar_url, "https://p2.music.126.net/avatar.jpg");

        let fallback = parse_artist_avatar(
            &json!({"artist": {"id": 7, "picUrl": "https://example.test/p.jpg"}}),
            1,
            "fallback",
        )
        .unwrap();
        assert_eq!(fallback.name, "fallback");
        assert_eq!(fallback.avatar_url, "https://example.test/p.jpg");
        assert!(parse_artist_avatar(&json!({"artist": {"id": 7}}), 1, "x").is_none());
    }
}
