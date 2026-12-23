const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Extracts an 11-character YouTube video ID from common URL formats:
 * youtube.com/watch?v=, youtu.be/, youtube.com/shorts/, youtube.com/embed/, youtube.com/live/
 */
export function extractYouTubeId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Match URLs inside mixed message text
  const urlMatch = trimmed.match(
    /https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\/[^\s<>"']+/i,
  );
  const candidate = urlMatch ? urlMatch[0] : trimmed;

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.replace(/^(www\.|m\.|music\.)/, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = parsed.pathname.split('/').filter(Boolean)[0] ?? '';
      return YOUTUBE_ID_REGEX.test(id) ? id : null;
    }

    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const vParam = parsed.searchParams.get('v');
      if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
        return vParam;
      }

      const parts = parsed.pathname.split('/').filter(Boolean);
      if (
        parts.length >= 2 &&
        ['embed', 'shorts', 'live', 'v'].includes(parts[0].toLowerCase()) &&
        YOUTUBE_ID_REGEX.test(parts[1])
      ) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }

  return null;
}

export function extractYouTubeUrlFromText(text: string): {
  videoId: string;
  url: string;
} | null {
  const urlMatch = text.match(
    /https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\/[^\s<>"']+/i,
  );
  if (!urlMatch) return null;
  const videoId = extractYouTubeId(urlMatch[0]);
  if (!videoId) return null;
  return { videoId, url: urlMatch[0].slice(0, 300) };
}

export function getYouTubeWatchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function getYouTubeEmbedUrl(videoId: string, autoplay = true): string {
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
  });
  if (autoplay) {
    params.set('autoplay', '1');
  }
  return `https://www.youtube.com/embed/${videoId}?${params.toString()}`;
}

export function getYouTubeThumbnailUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
}

/**
 * Strips the raw YouTube URL out of caption text if the user only pasted the link,
 * keeping any personal note intact.
 */
export function extractCaptionWithoutUrl(text: string, rawUrl: string): string {
  return text.replace(rawUrl, '').replace(/\s+/g, ' ').trim();
}
