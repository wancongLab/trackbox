// =============================================================
// Trackbox — NetEase API client
// =============================================================
//
// Trackbox talks to the local Netease_url service by default; Rust translates
// the /api/* dialect below into its native routes (D-002).
//
// Compatibility endpoints (all POST, JSON with timestamp + ip):
//   /api/ip              — get IP (used as ping)
//   /api/search         — search music
//   /api/getSongInfo    — song details
//   /api/getSongLyric   — lyrics
//   /api/getSongUrl     — audio stream URL
//   /api/getAlbum       — album details
//   /api/playlist_trackall — playlist details
//
// Response wrapper: { code, message, data }
// =============================================================

import { invoke } from "@tauri-apps/api/core";
import {
  buildPingUrl,
  getApiConfig,
  isLocalApiBase,
} from "./apiConfig";
import { normalizePlaybackUrl } from "./playback";

// =============================================================
// Types
// =============================================================

export interface NeteaseSong {
  id: string;
  name: string;
  artists: { id?: number; name: string }[];
  album: { id?: number; name: string; picUrl?: string };
  duration: number;  // seconds
  isVip?: boolean;
}

export interface NeteasePlaylist {
  id: string;
  name: string;
  coverImgUrl: string;
  trackCount: number;
  creator: { nickname: string };
  tracks?: NeteaseSong[];
}

export interface ArtistAvatar {
  artistId: number;
  name: string;
  avatarUrl: string;
}

export interface SongArtwork {
  artistAvatar: ArtistAvatar | null;
  albumCoverUrl: string | null;
  artistId: string | null;
  albumId: string | null;
}

// =============================================================
// URL parsing
// =============================================================

export interface ParsedLink {
  type: "song" | "playlist" | "album" | "program" | "artist";
  id: string;
}

export function parseNeteaseLink(input: string): ParsedLink | null {
  const cleaned = input.trim();
  const songMatch = cleaned.match(/music\.163\.com\/(?:song|track)(?:\?|\/)\s*id=(\d+)/);
  if (songMatch) return { type: "song", id: songMatch[1] };

  const playlistMatch = cleaned.match(/music\.163\.com\/(?:playlist|toplist|discover\/toplist)(?:\?|\/)\s*id=(\d+)/);
  if (playlistMatch) return { type: "playlist", id: playlistMatch[1] };

  const albumMatch = cleaned.match(/music\.163\.com\/album(?:\?|\/)\s*id=(\d+)/);
  if (albumMatch) return { type: "album", id: albumMatch[1] };

  const programMatch = cleaned.match(/music\.163\.com\/(?:program|radio)(?:\?|\/)\s*id=(\d+)/);
  if (programMatch) return { type: "program", id: programMatch[1] };

  const artistMatch = cleaned.match(/music\.163\.com\/artist(?:\?|\/)\s*id=(\d+)/);
  if (artistMatch) return { type: "artist", id: artistMatch[1] };

  const idOnly = cleaned.match(/\bid[=:](\d{4,})/);
  if (idOnly) {
    if (/歌单|playlist/i.test(cleaned)) return { type: "playlist", id: idOnly[1] };
    if (/专辑|album/i.test(cleaned)) return { type: "album", id: idOnly[1] };
    if (/电台|program|radio/i.test(cleaned)) return { type: "program", id: idOnly[1] };
    if (/歌手|artist/i.test(cleaned)) return { type: "artist", id: idOnly[1] };
    return { type: "song", id: idOnly[1] };
  }

  // Fallback: bare numeric ID (e.g., "歌单 7856736102" or "7856736102")
  // Song/playlist/album IDs are typically 7-12 digits.
  const bareId = cleaned.match(/(?:歌单|playlist|专辑|album)?\s*\b(\d{7,12})\b/);
  if (bareId) {
    if (/歌单|playlist/i.test(cleaned)) return { type: "playlist", id: bareId[1] };
    if (/专辑|album/i.test(cleaned)) return { type: "album", id: bareId[1] };
    return { type: "song", id: bareId[1] };
  }

  return null;
}

// =============================================================
// Backend calls (Rust adds timestamp + ip automatically)
// =============================================================

async function apiPost<T>(path: string, params: Record<string, any> = {}): Promise<T> {
  const cleanParams: Record<string, any> = {};
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== "") cleanParams[k] = v;
  }
  return await invoke<T>("netease_get", { path, params: cleanParams });
}

// Response wrapper
interface ApiEnvelope<T> {
  code: number;
  message?: string;
  data?: T;
}

function extractData<T>(resp: ApiEnvelope<T>): T {
  if (resp && resp.code !== 200) {
    throw new Error(`API 错误 (${resp.code}): ${resp.message ?? "未知"}`);
  }
  return (resp?.data) as T;
}

// =============================================================
// Field normalization
// =============================================================

function parseDuration(s: string | number | undefined | null): number {
  if (typeof s === "number") return s > 10000 ? Math.floor(s / 1000) : s;
  if (typeof s !== "string") return 0;
  if (s.includes(":")) {
    const parts = s.split(":").map((p) => parseInt(p, 10));
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) return parts[0] * 60 + parts[1];
    if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2]))
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  const n = parseInt(s, 10);
  if (!isNaN(n)) return n > 10000 ? Math.floor(n / 1000) : n;
  return 0;
}

// Normalize various API field names into our internal NeteaseSong format.
// Compatible API (nextmusic.toubiec.cn) uses: id, name, singer (string),
//   album (string), picimg, duration (string like "3:43").
// Local API (Netease_url) uses: id, name, ar (array), al (object),
//   al_pic_url, duration (ms or seconds).
export function normalizeSong(raw: any): NeteaseSong {
  let artists: { id?: number; name: string }[] = [];
  // Public API: singer is a single string (could contain " / " separators)
  if (typeof raw.singer === "string" && raw.singer.trim()) {
    artists = raw.singer
      .split(/[,，/;&；]\s*/)
      .map((n: string) => n.trim())
      .filter(Boolean)
      .map((n: string, index: number) => ({
        // canonical_song exposes only the primary numeric id alongside its
        // joined display names, so attach it to the leading artist only.
        id: index === 0 && raw.artist_id ? Number(raw.artist_id) : undefined,
        name: n,
      }));
  }
  // Local API: ar is an array of {id, name}
  else if (Array.isArray(raw.ar) && raw.ar.length > 0) {
    artists = raw.ar
      .map((a: any) => ({ id: a?.id, name: a?.name ?? "" }))
      .filter((a: { name: string }) => !!a.name);
  }
  // Some other public API variant: ar_name (string)
  else if (typeof raw.ar_name === "string" && raw.ar_name.trim()) {
    artists = raw.ar_name
      .split(/[,，/;&；\s]+/)
      .map((n: string) => n.trim())
      .filter(Boolean)
      .map((n: string) => ({ name: n }));
  }
  // Netease_url list/search endpoints flatten artists to a plain string.
  else if (typeof raw.artists === "string" && raw.artists.trim()) {
    artists = raw.artists
      .split(/[,，/;&；]\s*/)
      .map((n: string) => n.trim())
      .filter(Boolean)
      .map((n: string) => ({ name: n }));
  }
  // Generic: artists array
  else if (Array.isArray(raw.artists) && raw.artists.length > 0) {
    artists = raw.artists
      .map((a: any) => ({ id: a?.id, name: a?.name ?? "" }))
      .filter((a: { name: string }) => !!a.name);
  }

  // Album: public API gives it as a string ("闭上眼睛的声音"),
  // local API as an object ({ name, picUrl, ... })
  // Use || (not ??) because the old expression's "" branch was never nullish
  // and therefore swallowed al_name / album.name in every native response.
  const albumName =
    (typeof raw.album === "string" ? raw.album : "") ||
    raw.al_name ||
    raw.al?.name ||
    raw.album?.name ||
    "";

  const albumPicUrl =
    raw.picimg ??
    raw.al_pic_url ??
    raw.al?.picUrl ??
    (typeof raw.album === "object" ? raw.album?.picUrl : undefined) ??
    raw.coverUrl ??
    "";

  let duration = 0;
  if (typeof raw.duration === "number") {
    duration = raw.duration > 10000 ? Math.floor(raw.duration / 1000) : raw.duration;
  } else if (typeof raw.duration === "string") {
    duration = parseDuration(raw.duration);
  } else if (typeof raw.dt === "number") {
    duration = Math.floor(raw.dt / 1000);
  }

  // 'free' indicates whether song is freely available. Inverted as isVip.
  // The native service reports the same concept as fee === 1.
  const isVip = raw.free === false || raw.fee === 1;

  return {
    id: String(raw.id ?? ""),
    name: raw.name ?? "",
    artists,
    album: {
      id: raw.album?.id ?? raw.al?.id ?? raw.album_id ?? raw.al_id ?? 0,
      name: albumName,
      picUrl: albumPicUrl || undefined,
    },
    duration,
    isVip,
  } as NeteaseSong;
}

// =============================================================
// API methods
// =============================================================

export async function getSongDetail(id: string | number): Promise<NeteaseSong> {
  const resp = await apiPost<ApiEnvelope<any>>("/api/getSongInfo", { id });
  return normalizeSong(extractData(resp));
}

const artistAvatarCache = new Map<string, Promise<ArtistAvatar | null>>();

/**
 * Resolve the primary artist avatar for a Netease song. The local service
 * supplies the artist id; Rust then asks Netease's public artist route for
 * the image (D-018). Failures are cached only for the current lookup, then
 * dropped so opening the editor again can retry after the service recovers.
 */
export function getArtistAvatar(songId: string | number): Promise<ArtistAvatar | null> {
  const key = String(songId);
  const cached = artistAvatarCache.get(key);
  if (cached) return cached;
  const lookup = invoke<ArtistAvatar | null>("netease_artist_avatar", { songId: key }).catch(
    (error) => {
      artistAvatarCache.delete(key);
      throw error;
    },
  );
  artistAvatarCache.set(key, lookup);
  return lookup;
}

/**
 * Fetch both pieces of artwork shown next to a song's identity: the primary
 * artist's avatar and the album cover URL. Each lookup is independent so an
 * artist endpoint failure never hides a valid album cover (and vice versa).
 */
export async function getSongArtwork(songId: string | number): Promise<SongArtwork> {
  const [avatarResult, detailResult] = await Promise.allSettled([
    getArtistAvatar(songId),
    getSongDetail(songId),
  ]);
  const avatar = avatarResult.status === "fulfilled" ? avatarResult.value : null;
  const detail = detailResult.status === "fulfilled" ? detailResult.value : null;
  const detailArtistId = detail?.artists?.find((artist) => artist.id)?.id;
  return {
    artistAvatar: avatar,
    albumCoverUrl:
      detail?.album.picUrl?.trim() || null,
    artistId: detailArtistId
      ? String(detailArtistId)
      : avatar?.artistId
      ? String(avatar.artistId)
      : null,
    albumId: detail?.album.id ? String(detail.album.id) : null,
  };
}

/** Web pages opened from the identity line, with search as a safe fallback for older imports. */
export function neteaseArtistUrl(
  artistId: string | null,
  artistName: string,
): string | null {
  if (artistId) return `https://music.163.com/#/artist?id=${encodeURIComponent(artistId)}`;
  const name = artistName.trim();
  return name
    ? `https://music.163.com/#/search/m/?s=${encodeURIComponent(name)}&type=100`
    : null;
}

export function neteaseAlbumUrl(
  albumId: string | null,
  albumName: string,
): string | null {
  if (albumId) return `https://music.163.com/#/album?id=${encodeURIComponent(albumId)}`;
  const name = albumName.trim();
  return name
    ? `https://music.163.com/#/search/m/?s=${encodeURIComponent(name)}&type=10`
    : null;
}

/** Match the primary artist returned by Netease against Trackbox's joined artist text. */
export function artistMatches(artist: string, avatarName: string): boolean {
  return artist
    .split(/\s*[/,，、;&；]\s*/)
    .filter(Boolean)
    .includes(avatarName);
}

export async function getPlaylistDetail(id: string | number): Promise<NeteasePlaylist & { tracks: NeteaseSong[] }> {
  // Rust handles local-native translation; legacy endpoints keep this path.
  const resp = await apiPost<ApiEnvelope<any>>("/api/playlist_trackall", { id });
  const data = extractData(resp);
  const songs = data?.songs ?? data?.tracks ?? [];
  const cover = data?.coverImage ?? data?.coverImgUrl ?? data?.picimg ?? "";
  return {
    id: String(data?.id ?? id),
    name: data?.name ?? "",
    coverImgUrl: cover,
    trackCount: data?.songCount ?? songs.length ?? 0,
    creator: {
      nickname:
        typeof data?.creator === "string"
          ? data.creator
          : data?.creator?.nickname ?? "",
    },
    tracks: (songs ?? []).map(normalizeSong),
  };
}

export async function getAlbumDetail(id: string | number): Promise<NeteasePlaylist & { tracks: NeteaseSong[] }> {
  const resp = await apiPost<ApiEnvelope<any>>("/api/getAlbum", { id });
  const data = extractData(resp);
  const songs = data?.songs ?? data?.tracks ?? [];
  const cover = data?.picimg ?? data?.coverImage ?? data?.coverImgUrl ?? "";
  return {
    id: String(data?.id ?? id),
    name: data?.name ?? "",
    coverImgUrl: cover,
    trackCount: data?.songCount ?? songs.length ?? 0,
    creator: {
      nickname:
        typeof data?.creator === "string"
          ? data.creator
          : data?.creator?.nickname ?? data?.artist ?? "",
    },
    tracks: (songs ?? []).map(normalizeSong),
  };
}

export async function searchSongs(keywords: string, limit = 30): Promise<NeteaseSong[]> {
  // ⚠️ v0.1.0 修复：API 返回 { code, data: { songs: [...], songCount } }
  // 之前 extractData(resp) 拿到的是 { songs, songCount } 对象，
  // 直接 .map(normalizeSong) 会报 "(data).map is not a function"
  const resp = await apiPost<ApiEnvelope<any>>("/api/search", { keyword: keywords, limit });
  const data = extractData(resp) ?? {};
  const songs = Array.isArray(data.songs) ? data.songs : [];
  return songs.map(normalizeSong);
}

// =============================================================
// Lyrics
// =============================================================

/**
 * Returns the raw LRC text. Public API mixes JSON header (作词/作曲) with
 * standard LRC lines; we strip JSON-shaped lines and keep [mm:ss.xx] lines.
 */
export function cleanLrcText(raw: string): string {
  if (!raw) return "";
  const out: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // Standard LRC: starts with [mm:ss.xx] or [mm:ss]
    if (/^\[\d{1,2}:\d{1,2}(?:[.:]\d{1,3})?\]/.test(trimmed)) {
      out.push(trimmed);
      continue;
    }
    // JSON header lines like {"t":0,"c":[{"tx":"作词: "},{"tx":"陈东"}]}
    // Strip them — they're metadata, not lyrics
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) continue;
    // Pure time tag with no text — skip
    if (/^\[[^\]]+\]$/.test(trimmed)) continue;
  }
  return out.join("\n");
}

export async function getLyric(id: string | number): Promise<{ lrc: string; tlyric: string; cleanLrc: string }> {
  const resp = await apiPost<ApiEnvelope<any>>("/api/getSongLyric", { id });
  const data = extractData(resp);
  let lrc = "";
  let tlyric = "";
  if (typeof data?.lrc === "string") {
    lrc = data.lrc;
  } else if (data?.lrc?.lyric) {
    lrc = data.lrc.lyric;
  }
  if (typeof data?.tlyric === "string") {
    tlyric = data.tlyric;
  } else if (data?.tlyric?.lyric) {
    tlyric = data.tlyric.lyric;
  }
  return { lrc, tlyric, cleanLrc: cleanLrcText(lrc) };
}

// =============================================================
// Download
// =============================================================

export async function getDownloadUrl(songId: string, quality = "lossless"): Promise<string> {
  const resp = await apiPost<ApiEnvelope<any>>("/api/getSongUrl", { id: songId, level: quality });
  const data = extractData(resp);
  const url = data?.url ?? "";
  if (!url) throw new Error("该歌曲需要 VIP 会员（Cookie）才能下载");
  // Only playback uses this helper; keep the Rust download path untouched (D-008).
  return normalizePlaybackUrl(url);
}

export async function downloadSong(
  songId: string,
  savePath: string,
  quality = "lossless",
): Promise<{ fileSize: number; fileName: string }> {
  const fileSize = await invoke<number>("netease_download", { songId, quality, savePath });
  const fileName = savePath.split("/").pop() ?? savePath;
  return { fileSize, fileName };
}

// =============================================================
// Health check
// =============================================================

export interface PingResult {
  ok: boolean;
  url: string;
  status: number | null;
  elapsedMs: number;
  error: string | null;
  apiType: string;
  
  
}

export async function ping(): Promise<PingResult> {
  const cfg = getApiConfig();
  const url = buildPingUrl(cfg.baseUrl);
  const started = Date.now();
  try {
    return await invoke<PingResult>("netease_ping");
  } catch (e: any) {
    return {
      ok: false,
      url,
      status: null,
      elapsedMs: Date.now() - started,
      error: String(e?.message ?? e),
      apiType: isLocalApiBase(cfg.baseUrl) ? "local" : "custom",

    };
  }
}

// =============================================================
// Conversion to internal format
// =============================================================

export interface ParsedSong {
  name: string;
  artist: string;
  album: string;
  durationSec: number;
  neteaseSongId: string;
  shareUrl: string;
  coverUrl: string;
  isVip: boolean;
}

export function neteaseSongToParsed(s: NeteaseSong): ParsedSong {
  return {
    name: s.name,
    artist: s.artists.map((a) => a.name).filter(Boolean).join(" / "),
    album: s.album?.name ?? "",
    durationSec: s.duration,
    neteaseSongId: String(s.id),
    shareUrl: `https://music.163.com/song?id=${s.id}`,
    coverUrl: s.album?.picUrl ?? "",
    isVip: !!s.isVip,
  };
}
