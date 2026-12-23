import { useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play } from 'lucide-react';
import { fetchVoiceClip } from '../lib/chatService';
import { formatCallDuration } from '../lib/format';

interface VoiceMessageProps {
  roomId: string;
  messageId: string;
  durationSec: number;
  isMine: boolean;
}

// Deterministic waveform heights per message ID so every bubble looks organic and crisp
function buildWaveformBars(seed: string, count = 24): number[] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 100000;
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    hash = (hash * 1103515245 + 12345) & 0x7fffffff;
    const norm = (hash % 100) / 100;
    bars.push(0.24 + norm * 0.72);
  }
  return bars;
}

export function VoiceMessage({
  roomId,
  messageId,
  durationSec,
  isMine,
}: VoiceMessageProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioSrc, setAudioSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [error, setError] = useState('');

  const bars = buildWaveformBars(messageId, 24);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const ensureAudio = async (): Promise<HTMLAudioElement | null> => {
    if (audioRef.current && audioSrc) {
      return audioRef.current;
    }

    setLoading(true);
    setError('');
    try {
      const clip = await fetchVoiceClip(roomId, messageId);
      if (!clip || !clip.audioData) {
        setError('Audio unavailable');
        return null;
      }
      setAudioSrc(clip.audioData);
      const audio = new Audio(clip.audioData);
      audio.onloadedmetadata = () => {
        // ready
      };
      audio.ontimeupdate = () => {
        const total = audio.duration || durationSec || 1;
        setCurrentTime(audio.currentTime);
        setProgress(Math.min(1, audio.currentTime / total));
      };
      audio.onended = () => {
        setPlaying(false);
        setProgress(0);
        setCurrentTime(0);
      };
      audio.onerror = () => {
        setPlaying(false);
        setError('Playback failed');
      };
      audioRef.current = audio;
      return audio;
    } catch {
      setError('Could not load audio');
      return null;
    } finally {
      setLoading(false);
    }
  };

  const handleTogglePlay = async () => {
    if (playing && audioRef.current) {
      audioRef.current.pause();
      setPlaying(false);
      return;
    }

    const audio = await ensureAudio();
    if (!audio) return;

    try {
      await audio.play();
      setPlaying(true);
    } catch {
      setError('Tap again to play');
      setPlaying(false);
    }
  };

  const handleSeek = (barIndex: number) => {
    const ratio = barIndex / bars.length;
    setProgress(ratio);
    if (audioRef.current && Number.isFinite(audioRef.current.duration)) {
      audioRef.current.currentTime = ratio * audioRef.current.duration;
      setCurrentTime(audioRef.current.currentTime);
    }
  };

  const displaySeconds = playing || currentTime > 0 ? currentTime : durationSec;

  return (
    <div className="flex w-60 max-w-full items-center gap-3 py-0.5 sm:w-64">
      <button
        type="button"
        onClick={() => void handleTogglePlay()}
        disabled={loading}
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95 ${
          isMine
            ? 'bg-white text-[#0D7A6F] hover:bg-white/90'
            : 'bg-[#0D7A6F] text-white hover:bg-[#0A6158]'
        }`}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : playing ? (
          <Pause className="h-4 w-4 fill-current" />
        ) : (
          <Play className="h-4 w-4 translate-x-[1px] fill-current" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div
          className="flex h-7 items-center gap-[3px]"
          role="slider"
          aria-label="Voice message progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          {bars.map((height, idx) => {
            const active = idx / bars.length <= progress && progress > 0;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleSeek(idx)}
                className="flex h-full flex-1 items-center focus:outline-none"
                tabIndex={-1}
                aria-hidden="true"
              >
                <span
                  className={`block w-full rounded-full transition-colors ${
                    isMine
                      ? active
                        ? 'bg-white'
                        : 'bg-white/40'
                      : active
                        ? 'bg-[#0D7A6F]'
                        : 'bg-[#CBD5E1]'
                  }`}
                  style={{ height: `${Math.round(height * 24)}px` }}
                />
              </button>
            );
          })}
        </div>

        <div
          className={`mt-0.5 flex items-center justify-between font-mono text-[10px] tabular-nums ${
            isMine ? 'text-white/80' : 'text-[#5B6472]'
          }`}
        >
          <span>{error || formatCallDuration(displaySeconds)}</span>
          <span className="font-sans">Voice note</span>
        </div>
      </div>
    </div>
  );
}
