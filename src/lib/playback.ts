// Playback URL and error helpers kept dependency-free so they can be unit tested.
// Root cause D-008: the local service returns NetEase CDN streams as HTTP; the
// production WebView blocks mixed content, while Rust downloads are unaffected.

const NETEASE_MEDIA_DOMAINS = ["music.126.net"];

export function normalizePlaybackUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    const isNeteaseCdn = NETEASE_MEDIA_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`),
    );
    // NetEase's CDN terminates HTTPS for every stream host. Upgrade only known
    // NetEase hosts; blindly upgrading other HTTP hosts could make them fail.
    if (url.protocol === "http:" && isNeteaseCdn) {
      url.protocol = "https:";
      return url.toString();
    }
    return trimmed;
  } catch {
    return trimmed;
  }
}

export function mediaErrorMessage(code?: number | null): string {
  switch (code) {
    case 1:
      return "播放已中断，请重试";
    case 2:
      return "音频网络加载失败，请检查网络后重试";
    case 3:
      return "音频解码失败，请重试或更换音质";
    case 4:
      return "浏览器无法播放该音频地址或格式";
    default:
      return "音频加载失败，请稍后重试";
  }
}
