import { useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { formatCallDuration } from '../lib/format';
import type { CallType } from '../types/chat';

interface IncomingCallBannerProps {
  callerName: string;
  callerPhoto: string;
  roomLabel: string;
  callType: CallType;
  onAccept: () => void;
  onDecline: () => void;
}

export function IncomingCallBanner({
  callerName,
  callerPhoto,
  roomLabel,
  callType,
  onAccept,
  onDecline,
}: IncomingCallBannerProps) {
  return (
    <div className="fixed inset-x-4 top-4 z-50 mx-auto max-w-md overflow-hidden rounded-3xl border border-white/15 bg-[#0F131A]/95 p-4 text-white shadow-2xl backdrop-blur-xl">
      <div className="flex items-center gap-3.5">
        <div className="relative shrink-0">
          <span className="absolute -inset-1 rounded-full bg-[#0D7A6F]/30 blur-sm" />
          <div className="relative rounded-full ring-2 ring-[#0D7A6F]/60">
            <Avatar name={callerName} src={callerPhoto} size="lg" />
          </div>
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-base font-semibold tracking-tight text-white">
            {callerName}
          </p>
          <p className="truncate text-xs text-white/70">
            {callType === 'video' ? 'Incoming video call' : 'Incoming audio call'}
            {roomLabel && roomLabel !== callerName ? ` · ${roomLabel}` : ''}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onDecline}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-[#EF4444] text-white shadow-lg transition-transform hover:bg-[#DC2626] active:scale-95"
            aria-label="Decline call"
            title="Decline"
          >
            <PhoneOff className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onAccept}
            className="flex h-12 w-12 items-center justify-center rounded-full bg-[#10B981] text-white shadow-lg transition-transform hover:bg-[#059669] active:scale-95"
            aria-label="Accept call"
            title="Accept"
          >
            {callType === 'video' ? (
              <Video className="h-5 w-5" />
            ) : (
              <Phone className="h-5 w-5" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

interface ActiveCallOverlayProps {
  peerName: string;
  peerPhoto: string;
  callType: CallType;
  callPhase: 'calling' | 'connecting' | 'connected';
  durationSec: number;
  isMuted: boolean;
  isCameraOff: boolean;
  hasLocalMedia: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => void;
  onEndCall: () => void;
}

export function ActiveCallOverlay({
  peerName,
  peerPhoto,
  callType,
  callPhase,
  durationSec,
  isMuted,
  isCameraOff,
  hasLocalMedia,
  localStream,
  remoteStream,
  onToggleMute,
  onToggleCamera,
  onFlipCamera,
  onEndCall,
}: ActiveCallOverlayProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, isCameraOff]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
  }, [remoteStream]);

  const hasRemoteVideo =
    callType === 'video' &&
    Boolean(remoteStream && remoteStream.getVideoTracks().length > 0);

  const phaseLabel =
    callPhase === 'connected'
      ? formatCallDuration(durationSec)
      : callPhase === 'connecting'
        ? 'Connecting...'
        : 'Calling...';

  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-[#0B0E13] text-white">
      {/* Hidden audio output for reliable voice playback */}
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {/* Full-bleed background remote video OR soft Instagram-style ambient gradient for audio */}
      {hasRemoteVideo ? (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className="absolute inset-0 h-full w-full bg-black object-cover"
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 38%, rgba(13,122,111,0.34) 0%, rgba(15,23,42,0.92) 52%, #0B0E13 100%)',
          }}
        />
      )}

      {/* Subtle scrim so controls & header always stay legible over bright video */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/70 via-black/30 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />

      {/* Top overlay bar */}
      <header className="relative z-10 flex items-center justify-between gap-4 px-5 pt-5 sm:px-8 sm:pt-6">
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-wide text-white/65">
            Chat Me · {callType === 'video' ? 'Video Call' : 'Audio Call'}
          </p>
        </div>

        <div className="flex flex-col items-center text-center">
          <h2 className="max-w-[220px] truncate text-base font-semibold tracking-tight text-white sm:max-w-sm sm:text-lg">
            {peerName}
          </h2>
          <p className="font-mono text-xs text-white/75 tabular-nums">{phaseLabel}</p>
        </div>

        <div className="flex w-[88px] justify-end">
          {callType === 'video' && localStream && !isCameraOff && (
            <button
              type="button"
              onClick={onFlipCamera}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md transition-colors hover:bg-white/25"
              title="Flip camera"
              aria-label="Flip camera"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Center portrait stage when remote video isn't active yet */}
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6">
        {!hasRemoteVideo && (
          <div className="flex flex-col items-center text-center">
            <div className="relative">
              <div className="absolute -inset-4 rounded-full bg-white/5 blur-md" />
              <div className="relative rounded-full ring-2 ring-white/20 shadow-2xl">
                <Avatar name={peerName} src={peerPhoto} size="xl" className="h-28 w-28 text-3xl sm:h-32 sm:w-32" />
              </div>
            </div>
            <h3 className="mt-6 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              {peerName}
            </h3>
            <p className="mt-1.5 font-mono text-sm text-white/75 tabular-nums">
              {phaseLabel}
            </p>
            {!hasLocalMedia && (
              <p className="mt-4 max-w-xs rounded-2xl border border-white/10 bg-black/40 px-4 py-2.5 text-xs leading-relaxed text-white/75 backdrop-blur-md">
                Microphone or camera access is unavailable in this browser. You can still listen to the call.
              </p>
            )}
          </div>
        )}

        {/* Instagram-style floating self-view PIP card */}
        {callType === 'video' && localStream && !isCameraOff && (
          <div className="absolute bottom-6 right-5 h-40 w-28 overflow-hidden rounded-2xl border border-white/25 bg-black shadow-2xl sm:bottom-8 sm:right-8 sm:h-52 sm:w-36">
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="h-full w-full scale-x-[-1] object-cover"
            />
          </div>
        )}
      </div>

      {/* Bottom floating pill control dock */}
      <div className="relative z-10 flex items-center justify-center px-4 pb-8 pt-2 sm:pb-10">
        <div className="flex items-center gap-3 rounded-full border border-white/15 bg-[#161B22]/85 px-4 py-3 shadow-2xl backdrop-blur-xl sm:gap-4 sm:px-5">
          {callType === 'video' && (
            <>
              <button
                type="button"
                onClick={onToggleCamera}
                className={`flex h-13 w-13 items-center justify-center rounded-full transition-all active:scale-95 ${
                  isCameraOff
                    ? 'bg-white text-[#111827]'
                    : 'bg-white/15 text-white hover:bg-white/25'
                }`}
                aria-label={isCameraOff ? 'Turn camera on' : 'Turn camera off'}
                title={isCameraOff ? 'Camera On' : 'Camera Off'}
              >
                {isCameraOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
              </button>

              <button
                type="button"
                onClick={onFlipCamera}
                className="flex h-13 w-13 items-center justify-center rounded-full bg-white/15 text-white transition-all hover:bg-white/25 active:scale-95"
                aria-label="Switch camera"
                title="Switch Camera"
              >
                <RefreshCw className="h-5 w-5" />
              </button>
            </>
          )}

          {callType === 'audio' && (
            <div
              className="flex h-13 w-13 items-center justify-center rounded-full bg-white/10 text-white/80"
              title="Audio output active"
              aria-hidden="true"
            >
              <Volume2 className="h-5 w-5" />
            </div>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            className={`flex h-13 w-13 items-center justify-center rounded-full transition-all active:scale-95 ${
              isMuted
                ? 'bg-white text-[#111827]'
                : 'bg-white/15 text-white hover:bg-white/25'
            }`}
            aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            title={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={onEndCall}
            className="flex h-13 w-13 items-center justify-center rounded-full bg-[#EF4444] text-white shadow-lg transition-all hover:bg-[#DC2626] active:scale-95"
            aria-label="End call"
            title="End Call"
          >
            <PhoneOff className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
