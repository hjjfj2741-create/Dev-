import { useState } from 'react';
import { ExternalLink, Maximize2, Play, Youtube } from 'lucide-react';
import {
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
  getYouTubeWatchUrl,
} from '../lib/youtube';

interface YouTubeCardProps {
  videoId: string;
  title?: string;
  url?: string;
  isMine: boolean;
  onExpandPlayer: () => void;
}

export function YouTubeCard({
  videoId,
  title,
  url,
  isMine,
  onExpandPlayer,
}: YouTubeCardProps) {
  const [playingInline, setPlayingInline] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const watchUrl = url && url.startsWith('http') ? url : getYouTubeWatchUrl(videoId);
  const displayTitle = title?.trim() || 'YouTube Video';

  return (
    <div
      className={`overflow-hidden rounded-xl border ${
        isMine ? 'border-white/15 bg-black/15' : 'border-[#E4E7EC] bg-[#F8F9FB]'
      }`}
    >
      <div className="relative aspect-video w-full overflow-hidden bg-[#181C22]">
        {playingInline ? (
          <iframe
            src={getYouTubeEmbedUrl(videoId, true)}
            title={displayTitle}
            className="h-full w-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        ) : (
          <button
            type="button"
            onClick={() => setPlayingInline(true)}
            className="group relative flex h-full w-full items-center justify-center text-left focus-visible:outline-offset-[-2px]"
            aria-label={`Play ${displayTitle}`}
          >
            {!thumbFailed ? (
              <img
                src={getYouTubeThumbnailUrl(videoId)}
                alt={displayTitle}
                referrerPolicy="no-referrer"
                onError={() => setThumbFailed(true)}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#1C2430] to-[#0D3B38] text-white/90">
                <Youtube className="h-10 w-10 text-[#FF3B30]" />
                <span className="px-4 text-center text-xs font-medium text-white/80">
                  Tap to play video
                </span>
              </div>
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />

            <span className="relative z-10 flex h-14 w-14 items-center justify-center rounded-full bg-[#DC2626] text-white shadow-lg transition-transform duration-200 group-hover:scale-110">
              <Play className="h-6 w-6 translate-x-[1px] fill-white" />
            </span>

            <span className="absolute bottom-2.5 left-3 right-3 z-10 truncate text-xs font-medium text-white/95">
              {displayTitle}
            </span>
          </button>
        )}
      </div>

      <div
        className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
          isMine ? 'text-white/90' : 'text-[#5B6472]'
        }`}
      >
        <span className="flex min-w-0 items-center gap-1.5 truncate font-medium">
          <Youtube className={`h-3.5 w-3.5 shrink-0 ${isMine ? 'text-white' : 'text-[#DC2626]'}`} />
          <span className="truncate">YouTube</span>
        </span>

        <div className="flex shrink-0 items-center gap-3">
          <button
            type="button"
            onClick={onExpandPlayer}
            className={`inline-flex items-center gap-1 whitespace-nowrap font-medium transition-opacity hover:opacity-80 ${
              isMine ? 'text-white' : 'text-[#0D7A6F]'
            }`}
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Expand
          </button>
          <a
            href={watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-1 whitespace-nowrap transition-opacity hover:opacity-80 ${
              isMine ? 'text-white/85' : 'text-[#5B6472]'
            }`}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open
          </a>
        </div>
      </div>
    </div>
  );
}
