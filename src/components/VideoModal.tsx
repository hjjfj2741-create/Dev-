import { useState } from 'react';
import { ExternalLink, Play, Send, X, Youtube } from 'lucide-react';
import {
  extractYouTubeId,
  getYouTubeEmbedUrl,
  getYouTubeThumbnailUrl,
  getYouTubeWatchUrl,
} from '../lib/youtube';
import type { ActiveVideoItem } from '../types/chat';

interface ShareVideoModalProps {
  onClose: () => void;
  onSend: (payload: { videoId: string; url: string; title: string; caption: string }) => Promise<void>;
}

export function ShareVideoModal({ onClose, onSend }: ShareVideoModalProps) {
  const [rawUrl, setRawUrl] = useState('');
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [thumbFailed, setThumbFailed] = useState(false);

  const videoId = extractYouTubeId(rawUrl);

  const handleUrlChange = (value: string) => {
    setRawUrl(value);
    setThumbFailed(false);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoId) {
      setError('Please paste a valid YouTube video or Shorts link.');
      return;
    }
    setSending(true);
    setError('');
    try {
      await onSend({
        videoId,
        url: getYouTubeWatchUrl(videoId),
        title: title.trim() || 'YouTube Video',
        caption: caption.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send video.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl border border-[#E4E7EC] bg-white p-6 shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E4E7EC] sm:hidden" />
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#DC2626]">
              <Youtube className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-semibold text-[#111827]">Share YouTube Video</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#5B6472] transition-colors hover:bg-[#F1F3F6] hover:text-[#111827]"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="yt-link-input" className="block text-sm font-medium text-[#111827]">
              YouTube Link
            </label>
            <input
              id="yt-link-input"
              type="text"
              autoFocus
              value={rawUrl}
              onChange={(e) => handleUrlChange(e.target.value)}
              placeholder="https://youtu.be/... or https://youtube.com/watch?v=..."
              className="mt-1.5 w-full rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-4 py-3 text-sm text-[#111827] placeholder:text-[#788292] focus:border-[#0D7A6F] focus:bg-white focus:outline-none"
            />
          </div>

          {videoId && (
            <div className="overflow-hidden rounded-xl border border-[#E4E7EC] bg-[#181C22]">
              <div className="relative aspect-video w-full">
                {!thumbFailed ? (
                  <img
                    src={getYouTubeThumbnailUrl(videoId)}
                    alt="YouTube preview"
                    referrerPolicy="no-referrer"
                    onError={() => setThumbFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#1C2430] to-[#0D3B38] text-white/80">
                    <Youtube className="h-10 w-10 text-[#DC2626]" />
                  </div>
                )}
                <div className="absolute inset-0 flex items-center justify-center bg-black/25">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#DC2626] text-white">
                    <Play className="h-5 w-5 translate-x-[1px] fill-white" />
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between bg-white px-3 py-2 text-xs text-[#5B6472]">
                <span className="font-mono tabular-nums">ID: {videoId}</span>
                <span className="font-medium text-[#0D7A6F]">Ready to send</span>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="yt-title-input" className="block text-sm font-medium text-[#111827]">
              Title (Optional)
            </label>
            <input
              id="yt-title-input"
              type="text"
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Check out this track"
              className="mt-1.5 w-full rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-4 py-2.5 text-sm text-[#111827] placeholder:text-[#788292] focus:border-[#0D7A6F] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="yt-caption-input" className="block text-sm font-medium text-[#111827]">
              Message (Optional)
            </label>
            <input
              id="yt-caption-input"
              type="text"
              maxLength={500}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Add a note with this video..."
              className="mt-1.5 w-full rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-4 py-2.5 text-sm text-[#111827] placeholder:text-[#788292] focus:border-[#0D7A6F] focus:bg-white focus:outline-none"
            />
          </div>

          {error && <p className="text-sm font-medium text-[#DC2626]">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-medium text-[#5B6472] transition-colors hover:bg-[#F1F3F6] hover:text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!videoId || sending}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0D7A6F] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0A6158] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {sending ? 'Sending...' : 'Send Video'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface WatchPlayerModalProps {
  video: ActiveVideoItem;
  onClose: () => void;
}

export function WatchPlayerModal({ video, onClose }: WatchPlayerModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl overflow-hidden rounded-2xl bg-[#11161D] text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-white">
              {video.title || 'YouTube Video'}
            </h2>
            <p className="text-xs text-white/65">Shared by {video.senderName}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <a
              href={video.url || getYouTubeWatchUrl(video.videoId)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white/90 transition-colors hover:bg-white/10"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open on YouTube
            </a>
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-full text-white/75 transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="aspect-video w-full bg-black">
          <iframe
            src={getYouTubeEmbedUrl(video.videoId, true)}
            title={video.title || 'YouTube Video'}
            className="h-full w-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </div>
      </div>
    </div>
  );
}
