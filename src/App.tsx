import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Check,
  Info,
  MessageSquare,
  Mic,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  Reply,
  Search,
  Send,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
  Youtube,
} from 'lucide-react';
import { Avatar } from './components/Avatar';
import { ActiveCallOverlay, IncomingCallBanner } from './components/CallOverlay';
import { ChatRoomInfoDrawer } from './components/ChatRoomInfoDrawer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GroupCreateModal } from './components/GroupCreateModal';
import { InviteModal } from './components/InviteModal';
import { FriendProfileModal, ProfileModal } from './components/ProfileModal';
import { SignInScreen } from './components/SignInScreen';
import { ShareVideoModal, WatchPlayerModal } from './components/VideoModal';
import { VoiceMessage } from './components/VoiceMessage';
import { YouTubeCard } from './components/YouTubeCard';
import {
  acceptInviteByCode,
  clearRoomActiveCall,
  createGroupRoom,
  deleteMessage,
  ensureUserProfileAndInvite,
  loadRoomMembers,
  renameGroupRoom,
  sendMessage,
  sendVoiceMessage,
  updateUserProfile,
} from './lib/chatService';
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
import {
  formatCallDuration,
  formatDateDivider,
  formatMessageTime,
  formatSidebarTime,
} from './lib/format';
import {
  answerIncomingCall,
  declineIncomingCall,
  endActiveCall,
  startOutgoingCall,
  switchCallCamera,
  type CallSession,
} from './lib/webrtc';
import {
  extractCaptionWithoutUrl,
  extractYouTubeUrlFromText,
  getYouTubeWatchUrl,
} from './lib/youtube';
import type {
  ActiveVideoItem,
  CallType,
  MessageDoc,
  ReplyDraft,
  RoomDoc,
  RoomMemberDoc,
  ToastItem,
  UserProfile,
} from './types/chat';

const MAX_VOICE_SECONDS = 45;

function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not encode audio.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

function ChatMeWorkspace() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  // URL invite parameters (?invite=CODE or ?join=CODE)
  const [pendingInvite] = useState<{ code: string; kind: 'direct' | 'room' } | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const direct = params.get('invite');
    if (direct && direct.trim().length >= 6) {
      return { code: direct.trim().toUpperCase(), kind: 'direct' };
    }
    const join = params.get('join');
    if (join && join.trim().length >= 6) {
      return { code: join.trim().toUpperCase(), kind: 'room' };
    }
    return null;
  });
  const inviteHandledRef = useRef(false);

  // Rooms & selection
  const [rooms, setRooms] = useState<RoomDoc[]>([]);
  const [roomsLoaded, setRoomsLoaded] = useState(false);
  const [membersByRoom, setMembersByRoom] = useState<Record<string, RoomMemberDoc[]>>({});
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [roomFilter, setRoomFilter] = useState<'all' | 'direct' | 'group'>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Messages
  const [messages, setMessages] = useState<MessageDoc[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [composerText, setComposerText] = useState('');
  const [sending, setSending] = useState(false);
  const [replyDraft, setReplyDraft] = useState<ReplyDraft | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [sendingVoice, setSendingVoice] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const recordStartedAtRef = useRef<number | null>(null);
  const recordCancelledRef = useRef(false);

  // Modals & drawers
  const [inviteModalState, setInviteModalState] = useState<{
    open: boolean;
    tab: 'share' | 'group' | 'join';
  }>({ open: false, tab: 'share' });
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [videoShareOpen, setVideoShareOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [selectedFriend, setSelectedFriend] = useState<RoomMemberDoc | null>(null);
  const [infoDrawerOpen, setInfoDrawerOpen] = useState(false);
  const [expandedVideo, setExpandedVideo] = useState<ActiveVideoItem | null>(null);
  const [emptyArtFailed, setEmptyArtFailed] = useState(false);

  // Toasts
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Calling state
  const callSessionRef = useRef<CallSession | null>(null);
  const callStartTimeRef = useRef<number | null>(null);
  const callTimerRef = useRef<number | null>(null);
  const callClosingRef = useRef(false);

  const [dismissedCallIds, setDismissedCallIds] = useState<Set<string>>(() => new Set());
  const [activeCallUI, setActiveCallUI] = useState<{
    roomId: string;
    callId: string;
    peerName: string;
    peerPhoto: string;
    callType: CallType;
    phase: 'calling' | 'connecting' | 'connected';
    durationSec: number;
    isMuted: boolean;
    isCameraOff: boolean;
    hasLocalMedia: boolean;
    localStream: MediaStream | null;
    remoteStream: MediaStream | null;
  } | null>(null);

  const pushToast = useCallback(
    (text: string, tone: ToastItem['tone'] = 'info') => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3600);
    },
    [],
  );

  // 1. Auth readiness gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setRooms([]);
        setRoomsLoaded(false);
        setActiveRoomId(null);
        setMessages([]);
        return;
      }

      setProfileLoading(true);
      try {
        const userProfile = await ensureUserProfileAndInvite(user);
        setProfile(userProfile);
      } catch (err) {
        console.error('Failed to ensure profile:', err);
        pushToast('Unable to load your profile. Please refresh.', 'error');
      } finally {
        setProfileLoading(false);
      }
    });
    return unsub;
  }, [pushToast]);

  const uid = profile?.uid;

  // 2. Live rooms subscription
  useEffect(() => {
    if (!authReady || !uid) return;
    const roomsQuery = query(
      collection(db, 'rooms'),
      where('memberIds', 'array-contains', uid),
      limit(50),
    );

    const unsub = onSnapshot(
      roomsQuery,
      (snapshot) => {
        const loaded = snapshot.docs.map((d) => d.data() as RoomDoc);
        loaded.sort((a, b) => {
          const tA = a.lastMessageAt?.toMillis?.() ?? a.updatedAt?.toMillis?.() ?? 0;
          const tB = b.lastMessageAt?.toMillis?.() ?? b.updatedAt?.toMillis?.() ?? 0;
          return tB - tA;
        });
        setRooms(loaded);
        setRoomsLoaded(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'rooms');
      },
    );

    return unsub;
  }, [authReady, uid]);

  // 3. Load members once per room (cached)
  useEffect(() => {
    if (!uid || rooms.length === 0) return;
    let cancelled = false;
    rooms.forEach((room) => {
      const existing = membersByRoom[room.id];
      if (existing && existing.length === room.memberIds.length) return;
      void loadRoomMembers(room.id)
        .then((list) => {
          if (!cancelled) {
            setMembersByRoom((prev) => ({ ...prev, [room.id]: list }));
          }
        })
        .catch((err) => {
          console.error('Could not load room members:', err);
        });
    });
    return () => {
      cancelled = true;
    };
  }, [rooms, uid, membersByRoom]);

  // 4. Auto-handle ?invite= or ?join= URL parameter once logged in
  useEffect(() => {
    if (!profile || !roomsLoaded || !pendingInvite || inviteHandledRef.current) return;
    inviteHandledRef.current = true;

    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('invite');
    cleanUrl.searchParams.delete('join');
    window.history.replaceState({}, '', cleanUrl.toString());

    void acceptInviteByCode(pendingInvite.code, profile, rooms)
      .then((res) => {
        setActiveRoomId(res.roomId);
        pushToast(
          res.alreadyMember
            ? `Opened chat with "${res.label}".`
            : `Connected with "${res.label}". Say hello!`,
          'success',
        );
      })
      .catch((err) => {
        pushToast(
          err instanceof Error ? err.message : 'Invite link could not be opened.',
          'error',
        );
      });
  }, [profile, roomsLoaded, pendingInvite, rooms, pushToast]);

  // 5. Live messages subscription for active room
  useEffect(() => {
    if (!authReady || !uid || !activeRoomId) {
      setMessages([]);
      return;
    }

    setMessagesLoading(true);
    const messagesPath = `rooms/${activeRoomId}/messages`;
    const messagesQuery = query(
      collection(db, messagesPath),
      orderBy('createdAt', 'asc'),
      limit(120),
    );

    const unsub = onSnapshot(
      messagesQuery,
      (snapshot) => {
        setMessages(snapshot.docs.map((d) => d.data() as MessageDoc));
        setMessagesLoading(false);
      },
      (error) => {
        setMessagesLoading(false);
        handleFirestoreError(error, OperationType.LIST, messagesPath);
      },
    );

    return unsub;
  }, [authReady, uid, activeRoomId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, activeRoomId]);

  const getRoomDisplay = useCallback(
    (room: RoomDoc): { title: string; photo: string; subtitle: string; otherMember: RoomMemberDoc | null } => {
      const members = membersByRoom[room.id] ?? [];
      if (room.type === 'group') {
        return {
          title: room.name,
          photo: '',
          subtitle: `${room.memberIds.length} members · Code ${room.inviteCode}`,
          otherMember: null,
        };
      }
      const other = members.find((m) => m.uid !== uid) ?? null;
      return {
        title: other?.displayName || room.name || 'Friend',
        photo: other?.photoURL || '',
        subtitle: 'Direct Message',
        otherMember: other,
      };
    },
    [membersByRoom, uid],
  );

  const activeRoom = useMemo(
    () => rooms.find((r) => r.id === activeRoomId) ?? null,
    [rooms, activeRoomId],
  );

  const activeMembers = useMemo(
    () => (activeRoom ? membersByRoom[activeRoom.id] ?? [] : []),
    [activeRoom, membersByRoom],
  );

  const filteredRooms = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rooms.filter((room) => {
      if (roomFilter !== 'all' && room.type !== roomFilter) return false;
      if (!q) return true;
      const meta = getRoomDisplay(room);
      return (
        meta.title.toLowerCase().includes(q) ||
        room.lastMessageText.toLowerCase().includes(q)
      );
    });
  }, [rooms, roomFilter, searchTerm, getRoomDisplay]);

  const incomingCallRoom = useMemo(() => {
    if (!uid || activeCallUI) return null;
    return (
      rooms.find(
        (r) =>
          Boolean(r.activeCallId) &&
          r.activeCallType !== 'none' &&
          Boolean(r.activeCallBy) &&
          r.activeCallBy !== uid &&
          !dismissedCallIds.has(r.activeCallId),
      ) ?? null
    );
  }, [rooms, uid, activeCallUI, dismissedCallIds]);

  const incomingCaller = useMemo(() => {
    if (!incomingCallRoom) return null;
    const members = membersByRoom[incomingCallRoom.id] ?? [];
    const caller = members.find((m) => m.uid === incomingCallRoom.activeCallBy);
    return {
      name: caller?.displayName || getRoomDisplay(incomingCallRoom).title,
      photo: caller?.photoURL || '',
    };
  }, [incomingCallRoom, membersByRoom, getRoomDisplay]);

  const clearCallTimer = useCallback(() => {
    if (callTimerRef.current !== null) {
      window.clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }
  }, []);

  const startCallTimer = useCallback(() => {
    if (callTimerRef.current !== null) return;
    callStartTimeRef.current = Date.now();
    callTimerRef.current = window.setInterval(() => {
      if (!callStartTimeRef.current) return;
      const elapsed = Math.floor((Date.now() - callStartTimeRef.current) / 1000);
      setActiveCallUI((prev) => (prev ? { ...prev, durationSec: elapsed } : null));
    }, 1000);
  }, []);

  const cleanupRecorder = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    recordStreamRef.current?.getTracks().forEach((t) => t.stop());
    recordStreamRef.current = null;
    mediaRecorderRef.current = null;
    recordStartedAtRef.current = null;
    setIsRecording(false);
    setRecordingSec(0);
  }, []);

  useEffect(() => {
    return () => {
      clearCallTimer();
      cleanupRecorder();
      if (callSessionRef.current) {
        void endActiveCall(callSessionRef.current, 0, false);
        callSessionRef.current = null;
      }
    };
  }, [clearCallTimer, cleanupRecorder]);

  // Voice recording actions
  const handleStartRecording = async () => {
    if (!activeRoom || !profile || isRecording || sendingVoice) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      pushToast('Voice recording is not supported in this browser.', 'error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickAudioMimeType();
      const recorder = new MediaRecorder(
        stream,
        mimeType
          ? { mimeType, audioBitsPerSecond: 20000 }
          : { audioBitsPerSecond: 20000 },
      );

      recordChunksRef.current = [];
      recordCancelledRef.current = false;
      recordStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      recordStartedAtRef.current = Date.now();

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        const cancelled = recordCancelledRef.current;
        const durationSec = recordStartedAtRef.current
          ? Math.max(0.5, (Date.now() - recordStartedAtRef.current) / 1000)
          : 1;
        const chunks = recordChunksRef.current.slice();
        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        cleanupRecorder();

        if (cancelled || chunks.length === 0) return;

        setSendingVoice(true);
        try {
          const blob = new Blob(chunks, { type: finalMime });
          const dataUrl = await blobToDataUrl(blob);
          await sendVoiceMessage(activeRoom.id, profile, {
            audioDataUrl: dataUrl,
            mimeType: finalMime,
            durationSec: Math.min(MAX_VOICE_SECONDS, durationSec),
            replyTo: replyDraft,
          });
          setReplyDraft(null);
        } catch (err) {
          pushToast(
            err instanceof Error ? err.message : 'Could not send voice message.',
            'error',
          );
        } finally {
          setSendingVoice(false);
        }
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingSec(0);

      recordTimerRef.current = window.setInterval(() => {
        if (!recordStartedAtRef.current) return;
        const elapsed = Math.floor((Date.now() - recordStartedAtRef.current) / 1000);
        setRecordingSec(elapsed);
        if (elapsed >= MAX_VOICE_SECONDS && mediaRecorderRef.current?.state === 'recording') {
          mediaRecorderRef.current.stop();
          pushToast('Maximum 45s voice note reached — sending now.', 'info');
        }
      }, 250);
    } catch {
      cleanupRecorder();
      pushToast('Microphone permission was denied.', 'error');
    }
  };

  const handleStopAndSendRecording = () => {
    recordCancelledRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleCancelRecording = () => {
    recordCancelledRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupRecorder();
    }
  };

  // Call lifecycle actions
  const finishCall = useCallback(
    async (writeRemote: boolean, remoteReason?: 'ended' | 'declined') => {
      if (callClosingRef.current) return;
      callClosingRef.current = true;
      clearCallTimer();

      const session = callSessionRef.current;
      const duration = callStartTimeRef.current
        ? Math.floor((Date.now() - callStartTimeRef.current) / 1000)
        : 0;
      callStartTimeRef.current = null;
      callSessionRef.current = null;
      setActiveCallUI(null);

      if (session) {
        await endActiveCall(session, duration, writeRemote);
        if (profile && session.role === 'caller') {
          const callStatus =
            remoteReason === 'declined'
              ? 'declined'
              : duration > 0
                ? 'completed'
                : 'missed';
          await sendMessage(session.roomId, profile, {
            type: 'call',
            text: session.callType === 'video' ? 'Video call' : 'Audio call',
            callDuration: duration,
            callKind: session.callType,
            callStatus,
          }).catch(() => {});
        }
        if (remoteReason === 'declined') {
          pushToast('Call declined.', 'info');
        } else if (duration > 0) {
          pushToast(`Call ended (${formatCallDuration(duration)})`, 'info');
        }
      }

      callClosingRef.current = false;
    },
    [clearCallTimer, profile, pushToast],
  );

  const handleStartCall = async (callType: CallType) => {
    if (!activeRoom || !profile) return;
    if (activeCallUI) {
      pushToast('A call is already active.', 'info');
      return;
    }

    const peer = getRoomDisplay(activeRoom);
    callClosingRef.current = false;

    try {
      const { session, hasLocalMedia } = await startOutgoingCall(
        activeRoom.id,
        profile,
        callType,
        {
          onRemoteStream: (stream) => {
            setActiveCallUI((prev) => (prev ? { ...prev, remoteStream: stream } : null));
          },
          onStatusChange: (status) => {
            if (status === 'active') {
              setActiveCallUI((prev) =>
                prev ? { ...prev, phase: 'connected' } : null,
              );
              startCallTimer();
            }
          },
          onEndedRemotely: (reason) => {
            void finishCall(false, reason);
          },
        },
      );

      callSessionRef.current = session;
      setActiveCallUI({
        roomId: activeRoom.id,
        callId: session.callId,
        peerName: peer.title,
        peerPhoto: peer.photo,
        callType,
        phase: 'calling',
        durationSec: 0,
        isMuted: false,
        isCameraOff: false,
        hasLocalMedia,
        localStream: session.localStream,
        remoteStream: session.remoteStream,
      });

      if (!hasLocalMedia) {
        pushToast('No mic/camera detected — call is still ringing.', 'info');
      }
    } catch (err) {
      console.error('Start call failed:', err);
      await clearRoomActiveCall(activeRoom.id).catch(() => {});
      pushToast('Could not start call. Please try again.', 'error');
    }
  };

  const handleAcceptIncomingCall = async () => {
    if (!incomingCallRoom || !profile || !incomingCaller) return;
    const callType: CallType =
      incomingCallRoom.activeCallType === 'video' ? 'video' : 'audio';
    const roomId = incomingCallRoom.id;
    const callId = incomingCallRoom.activeCallId;
    callClosingRef.current = false;

    setActiveRoomId(roomId);

    try {
      const { session, hasLocalMedia } = await answerIncomingCall(
        roomId,
        callId,
        profile,
        callType,
        {
          onRemoteStream: (stream) => {
            setActiveCallUI((prev) => (prev ? { ...prev, remoteStream: stream } : null));
          },
          onStatusChange: (status) => {
            if (status === 'active') {
              setActiveCallUI((prev) =>
                prev ? { ...prev, phase: 'connected' } : null,
              );
              startCallTimer();
            }
          },
          onEndedRemotely: (reason) => {
            void finishCall(false, reason);
          },
        },
      );

      callSessionRef.current = session;
      setActiveCallUI({
        roomId,
        callId,
        peerName: incomingCaller.name,
        peerPhoto: incomingCaller.photo,
        callType,
        phase: 'connecting',
        durationSec: 0,
        isMuted: false,
        isCameraOff: false,
        hasLocalMedia,
        localStream: session.localStream,
        remoteStream: session.remoteStream,
      });
    } catch (err) {
      setDismissedCallIds((prev) => new Set(prev).add(callId));
      pushToast(
        err instanceof Error ? err.message : 'Could not join the call.',
        'error',
      );
    }
  };

  const handleDeclineIncomingCall = async () => {
    if (!incomingCallRoom) return;
    const { id: roomId, activeCallId: callId } = incomingCallRoom;
    setDismissedCallIds((prev) => new Set(prev).add(callId));
    await declineIncomingCall(roomId, callId);
    pushToast('Call declined.', 'info');
  };

  const handleToggleMute = () => {
    const stream = callSessionRef.current?.localStream;
    if (!stream) {
      pushToast('Microphone is unavailable.', 'info');
      return;
    }
    const nextMuted = !(activeCallUI?.isMuted ?? false);
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setActiveCallUI((prev) => (prev ? { ...prev, isMuted: nextMuted } : null));
  };

  const handleToggleCamera = () => {
    const stream = callSessionRef.current?.localStream;
    if (!stream || stream.getVideoTracks().length === 0) {
      pushToast('Camera is unavailable.', 'info');
      return;
    }
    const nextOff = !(activeCallUI?.isCameraOff ?? false);
    stream.getVideoTracks().forEach((t) => {
      t.enabled = !nextOff;
    });
    setActiveCallUI((prev) => (prev ? { ...prev, isCameraOff: nextOff } : null));
  };

  const handleFlipCamera = async () => {
    const session = callSessionRef.current;
    if (!session) return;
    const updated = await switchCallCamera(session);
    if (updated) {
      setActiveCallUI((prev) => (prev ? { ...prev, localStream: updated } : null));
    } else {
      pushToast('No secondary camera available on this device.', 'info');
    }
  };

  const detectedYouTube = useMemo(
    () => extractYouTubeUrlFromText(composerText),
    [composerText],
  );

  const handleSendComposer = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeRoom || !profile) return;
    const raw = composerText.trim();
    if (!raw || sending) return;

    setSending(true);
    try {
      if (detectedYouTube) {
        const note = extractCaptionWithoutUrl(raw, detectedYouTube.url);
        await sendMessage(activeRoom.id, profile, {
          type: 'youtube',
          text: note,
          youtubeId: detectedYouTube.videoId,
          youtubeUrl: getYouTubeWatchUrl(detectedYouTube.videoId),
          youtubeTitle: note ? note.slice(0, 80) : 'YouTube Video',
          replyTo: replyDraft,
        });
      } else {
        await sendMessage(activeRoom.id, profile, {
          type: 'text',
          text: raw,
          replyTo: replyDraft,
        });
      }
      setComposerText('');
      setReplyDraft(null);
      composerRef.current?.focus();
    } catch (err) {
      console.error('Send failed:', err);
      pushToast('Could not send message. Please try again.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleSendYouTubeModal = async (payload: {
    videoId: string;
    url: string;
    title: string;
    caption: string;
  }) => {
    if (!activeRoom || !profile) return;
    await sendMessage(activeRoom.id, profile, {
      type: 'youtube',
      text: payload.caption,
      youtubeId: payload.videoId,
      youtubeUrl: payload.url,
      youtubeTitle: payload.title,
      replyTo: replyDraft,
    });
    setReplyDraft(null);
    pushToast('YouTube video shared.', 'success');
  };

  const handleDeleteMessage = async (msg: MessageDoc) => {
    if (!activeRoom) return;
    try {
      await deleteMessage(activeRoom.id, msg.id, msg.type === 'voice');
      pushToast('Message deleted.', 'info');
    } catch {
      pushToast('Could not delete message.', 'error');
    }
  };

  const handleAcceptInviteCode = async (code: string) => {
    if (!profile) return;
    const res = await acceptInviteByCode(code, profile, rooms);
    setActiveRoomId(res.roomId);
    pushToast(
      res.alreadyMember
        ? `Opened chat with "${res.label}".`
        : `Connected with "${res.label}".`,
      'success',
    );
  };

  const handleCreateGroup = async (groupName: string) => {
    if (!profile) return;
    const room = await createGroupRoom(groupName, profile);
    setActiveRoomId(room.id);
    pushToast(`Group "${room.name}" created. Share the invite link!`, 'success');
    setInviteModalState({ open: true, tab: 'group' });
  };

  const handleRenameGroup = async (newName: string) => {
    if (!activeRoom) return;
    await renameGroupRoom(activeRoom.id, newName);
    pushToast('Group name updated.', 'success');
  };

  const handleSaveProfile = async (displayName: string, bio: string) => {
    if (!profile) return;
    const updated = await updateUserProfile(profile, displayName, bio);
    setProfile(updated);
    pushToast('Profile updated.', 'success');
  };

  const handleSignOut = async () => {
    setProfileModalOpen(false);
    await signOutUser();
    pushToast('Signed out successfully.', 'info');
  };

  if (!authReady || (firebaseUser && profileLoading)) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#F5F6F8]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#0D7A6F] border-t-transparent" />
        <p className="text-sm text-[#5B6472]">Loading Chat Me...</p>
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return (
      <SignInScreen
        pendingInviteCode={pendingInvite?.code ?? null}
        pendingInviteKind={pendingInvite?.kind ?? null}
        onSignIn={async () => {
          await signInWithGoogle();
        }}
      />
    );
  }

  const activeMeta = activeRoom ? getRoomDisplay(activeRoom) : null;
  const sharedVideoCount = messages.filter((m) => m.type === 'youtube').length;
  const directCount = rooms.filter((r) => r.type === 'direct').length;
  const groupCount = rooms.filter((r) => r.type === 'group').length;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#F5F6F8]">
      {incomingCallRoom && incomingCaller && (
        <IncomingCallBanner
          callerName={incomingCaller.name}
          callerPhoto={incomingCaller.photo}
          roomLabel={getRoomDisplay(incomingCallRoom).title}
          callType={incomingCallRoom.activeCallType === 'video' ? 'video' : 'audio'}
          onAccept={handleAcceptIncomingCall}
          onDecline={handleDeclineIncomingCall}
        />
      )}

      {activeCallUI && (
        <ActiveCallOverlay
          peerName={activeCallUI.peerName}
          peerPhoto={activeCallUI.peerPhoto}
          callType={activeCallUI.callType}
          callPhase={activeCallUI.phase}
          durationSec={activeCallUI.durationSec}
          isMuted={activeCallUI.isMuted}
          isCameraOff={activeCallUI.isCameraOff}
          hasLocalMedia={activeCallUI.hasLocalMedia}
          localStream={activeCallUI.localStream}
          remoteStream={activeCallUI.remoteStream}
          onToggleMute={handleToggleMute}
          onToggleCamera={handleToggleCamera}
          onFlipCamera={() => void handleFlipCamera()}
          onEndCall={() => void finishCall(true)}
        />
      )}

      {/* LEFT SIDEBAR */}
      <aside
        className={`${
          activeRoomId ? 'hidden lg:flex' : 'flex'
        } h-full w-full flex-col border-r border-[#E4E7EC] bg-white lg:w-[340px] lg:shrink-0`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[#E4E7EC] px-5 py-3.5">
          <span className="whitespace-nowrap text-lg font-bold tracking-tight text-[#111827]">
            Chat Me
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setGroupModalOpen(true)}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#5B6472] transition-colors hover:bg-[#F1F3F6] hover:text-[#111827]"
              title="New group chat"
              aria-label="New group chat"
            >
              <Users className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setInviteModalState({ open: true, tab: 'share' })}
              className="flex h-10 w-10 items-center justify-center rounded-xl text-[#0D7A6F] transition-colors hover:bg-[#E8F4F2]"
              title="Invite friends"
              aria-label="Invite friends"
            >
              <UserPlus className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              className="ml-1 rounded-full transition-opacity hover:opacity-85"
              title="My Profile"
              aria-label="My Profile"
            >
              <Avatar name={profile.displayName} src={profile.photoURL} size="sm" />
            </button>
          </div>
        </div>

        <div className="space-y-2.5 border-b border-[#E4E7EC] px-4 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#788292]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search friends or groups..."
              className="w-full rounded-xl bg-[#F1F3F6] py-2.5 pl-10 pr-4 text-sm text-[#111827] placeholder:text-[#788292] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0D7A6F]/30"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-[#F1F3F6] p-1">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'direct', label: 'Direct' },
                { id: 'group', label: 'Groups' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoomFilter(item.id)}
                className={`min-h-[34px] flex-1 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  roomFilter === item.id
                    ? 'bg-white text-[#111827] shadow-sm'
                    : 'text-[#5B6472] hover:text-[#111827]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="chat-scroll flex-1 overflow-y-auto pb-20 lg:pb-3">
          {!roomsLoaded ? (
            <div className="space-y-3 p-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="h-11 w-11 animate-pulse rounded-full bg-[#F1F3F6]" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3.5 w-28 animate-pulse rounded bg-[#F1F3F6]" />
                    <div className="h-3 w-44 animate-pulse rounded bg-[#F1F3F6]" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredRooms.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
              <MessageSquare className="h-10 w-10 text-[#CBD5E1]" />
              <p className="mt-3 text-sm font-semibold text-[#111827]">
                {searchTerm ? 'No chats found' : 'No conversations yet'}
              </p>
              <p className="mt-1 max-w-[230px] text-xs leading-relaxed text-[#5B6472]">
                {searchTerm
                  ? 'Try searching a different name.'
                  : 'Invite a friend using your link or start a new group chat.'}
              </p>
              {!searchTerm && (
                <div className="mt-5 flex w-full flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => setInviteModalState({ open: true, tab: 'share' })}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D7A6F] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0A6158]"
                  >
                    <UserPlus className="h-4 w-4" />
                    Invite Friends
                  </button>
                  <button
                    type="button"
                    onClick={() => setInviteModalState({ open: true, tab: 'join' })}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#E4E7EC] bg-white px-4 py-2.5 text-sm font-medium text-[#111827] transition-colors hover:bg-[#F5F6F8]"
                  >
                    Join with Code
                  </button>
                </div>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-[#F1F3F6]">
              {filteredRooms.map((room) => {
                const meta = getRoomDisplay(room);
                const isActive = room.id === activeRoomId;
                const isRinging =
                  Boolean(room.activeCallId) && room.activeCallType !== 'none';

                return (
                  <li key={room.id}>
                    <button
                      type="button"
                      onClick={() => setActiveRoomId(room.id)}
                      className={`flex min-h-[68px] w-full items-center gap-3.5 px-4 py-3 text-left transition-colors ${
                        isActive ? 'bg-[#E8F4F2]' : 'hover:bg-[#F8F9FB]'
                      }`}
                    >
                      <Avatar
                        name={meta.title}
                        src={meta.photo}
                        size="lg"
                        isGroup={room.type === 'group'}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="truncate text-sm font-semibold text-[#111827]">
                            {meta.title}
                          </span>
                          <span className="shrink-0 font-mono text-[11px] text-[#788292] tabular-nums">
                            {formatSidebarTime(room.lastMessageAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[#5B6472]">
                          {isRinging ? (
                            <span className="font-medium text-[#0D7A6F]">
                              {room.activeCallType === 'video'
                                ? 'Video call active...'
                                : 'Audio call active...'}
                            </span>
                          ) : (
                            room.lastMessageText || 'Start chatting'
                          )}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Desktop quick invite footer */}
        <div className="hidden items-center justify-between gap-2 border-t border-[#E4E7EC] bg-[#F8F9FB] px-4 py-3 lg:flex">
          <div className="min-w-0">
            <p className="text-[11px] text-[#5B6472]">My Invite Code</p>
            <p className="font-mono text-sm font-semibold tracking-wider text-[#111827] tabular-nums">
              {profile.inviteCode}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setInviteModalState({ open: true, tab: 'share' })}
            className="min-h-[38px] shrink-0 whitespace-nowrap rounded-lg bg-[#0D7A6F] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0A6158]"
          >
            Share Link
          </button>
        </div>

        {/* Mobile bottom tab bar */}
        <nav className="fixed inset-x-0 bottom-0 z-30 grid h-16 grid-cols-4 border-t border-[#E4E7EC] bg-white/95 backdrop-blur-md lg:hidden">
          <button
            type="button"
            onClick={() => setActiveRoomId(null)}
            className="flex flex-col items-center justify-center gap-0.5 text-[#0D7A6F]"
          >
            <MessageSquare className="h-5 w-5" />
            <span className="text-[11px] font-medium">Chats</span>
          </button>
          <button
            type="button"
            onClick={() => setInviteModalState({ open: true, tab: 'share' })}
            className="flex flex-col items-center justify-center gap-0.5 text-[#5B6472]"
          >
            <UserPlus className="h-5 w-5" />
            <span className="text-[11px] font-medium">Invite</span>
          </button>
          <button
            type="button"
            onClick={() => setGroupModalOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 text-[#5B6472]"
          >
            <Users className="h-5 w-5" />
            <span className="text-[11px] font-medium">Groups</span>
          </button>
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 text-[#5B6472]"
          >
            <Avatar
              name={profile.displayName}
              src={profile.photoURL}
              size="sm"
              className="h-6 w-6 text-[10px]"
            />
            <span className="text-[11px] font-medium">Profile</span>
          </button>
        </nav>
      </aside>

      {/* CENTER CHAT STAGE */}
      <main
        className={`${
          !activeRoomId ? 'hidden lg:flex' : 'flex'
        } h-full min-w-0 flex-1 flex-col bg-[#F5F6F8]`}
      >
        {!activeRoom || !activeMeta ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="w-full max-w-sm overflow-hidden rounded-3xl border border-[#E4E7EC] bg-white shadow-sm">
              <div className="aspect-[4/3] w-full bg-[#E8ECF0]">
                {!emptyArtFailed ? (
                  <img
                    src="/src/assets/images/empty_chat_calm_1798031571920.jpg"
                    alt="Chat Me calm workspace"
                    referrerPolicy="no-referrer"
                    onError={() => setEmptyArtFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#E8F4F2] to-[#E2E8F0]">
                    <MessageSquare className="h-12 w-12 text-[#0D7A6F]" />
                  </div>
                )}
              </div>
              <div className="p-6">
                <h2 className="text-xl font-semibold text-[#111827]">
                  Welcome to Chat Me
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#5B6472]">
                  Select a chat on the left, invite a friend with your personal link, or create a group for messaging, voice notes, calls, and YouTube sharing.
                </p>
                <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => setInviteModalState({ open: true, tab: 'share' })}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#0D7A6F] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0A6158]"
                  >
                    <UserPlus className="h-4 w-4" />
                    Invite Friends
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupModalOpen(true)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#E4E7EC] bg-white px-4 py-2.5 text-sm font-medium text-[#111827] transition-colors hover:bg-[#F5F6F8]"
                  >
                    <Users className="h-4 w-4" />
                    New Group
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Active chat header */}
            <header className="flex items-center justify-between gap-3 border-b border-[#E4E7EC] bg-white px-3 py-2.5 sm:px-5 sm:py-3">
              <div className="flex min-w-0 items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setActiveRoomId(null);
                    setInfoDrawerOpen(false);
                  }}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#5B6472] hover:bg-[#F1F3F6] lg:hidden"
                  aria-label="Back to chats"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (activeMeta.otherMember) {
                      setSelectedFriend(activeMeta.otherMember);
                    } else {
                      setInfoDrawerOpen(true);
                    }
                  }}
                  className="flex min-w-0 items-center gap-3 rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-[#F8F9FB]"
                >
                  <Avatar
                    name={activeMeta.title}
                    src={activeMeta.photo}
                    size="md"
                    isGroup={activeRoom.type === 'group'}
                  />
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-[#111827]">
                      {activeMeta.title}
                    </h2>
                    <p className="truncate text-xs text-[#5B6472]">
                      {activeMeta.subtitle}
                      {sharedVideoCount > 0
                        ? ` · ${sharedVideoCount} ${sharedVideoCount === 1 ? 'video' : 'videos'}`
                        : ''}
                    </p>
                  </div>
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleStartCall('audio')}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[#0D7A6F] transition-colors hover:bg-[#E8F4F2]"
                  title="Audio call"
                  aria-label="Start audio call"
                >
                  <Phone className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleStartCall('video')}
                  className="flex h-10 w-10 items-center justify-center rounded-xl text-[#0D7A6F] transition-colors hover:bg-[#E8F4F2]"
                  title="Video call"
                  aria-label="Start video call"
                >
                  <Video className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setInviteModalState({
                      open: true,
                      tab: activeRoom.type === 'group' ? 'group' : 'share',
                    })
                  }
                  className="hidden h-10 w-10 items-center justify-center rounded-xl text-[#5B6472] transition-colors hover:bg-[#F1F3F6] hover:text-[#111827] sm:flex"
                  title="Invite friends"
                  aria-label="Invite friends"
                >
                  <UserPlus className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setInfoDrawerOpen((open) => !open)}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                    infoDrawerOpen
                      ? 'bg-[#E8F4F2] text-[#0D7A6F]'
                      : 'text-[#5B6472] hover:bg-[#F1F3F6] hover:text-[#111827]'
                  }`}
                  title="Chat details"
                  aria-label="Chat details"
                >
                  <Info className="h-5 w-5" />
                </button>
              </div>
            </header>

            {/* Message timeline */}
            <div className="chat-scroll flex-1 overflow-y-auto px-4 py-5 sm:px-6">
              {messagesLoading ? (
                <div className="flex h-full items-center justify-center">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#0D7A6F] border-t-transparent" />
                </div>
              ) : messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <p className="text-sm font-medium text-[#111827]">
                    Start the conversation
                  </p>
                  <p className="mt-1 text-xs text-[#5B6472]">
                    Send a message, record a voice note, call, or share a YouTube link.
                  </p>
                </div>
              ) : (
                <div className="mx-auto max-w-3xl space-y-3">
                  {messages.map((msg, idx) => {
                    const prev = messages[idx - 1];
                    const currDay = formatDateDivider(msg.createdAt);
                    const prevDay = formatDateDivider(prev?.createdAt);
                    const showDate = Boolean(currDay && currDay !== prevDay);
                    const isMine = msg.senderId === profile.uid;

                    return (
                      <div key={msg.id}>
                        {showDate && (
                          <div className="my-4 flex items-center justify-center">
                            <span className="text-xs font-medium text-[#788292]">
                              {currDay}
                            </span>
                          </div>
                        )}

                        {msg.type === 'system' ? (
                          <div className="my-2 flex justify-center">
                            <p className="max-w-md rounded-xl border border-[#E4E7EC] bg-white/80 px-4 py-2 text-center text-xs leading-relaxed text-[#5B6472]">
                              {msg.text}
                            </p>
                          </div>
                        ) : msg.type === 'call' ? (
                          <div className="my-2 flex justify-center">
                            <div className="inline-flex items-center gap-2.5 rounded-xl border border-[#E4E7EC] bg-white px-4 py-2.5 text-xs text-[#111827]">
                              {msg.callStatus === 'missed' ||
                              msg.callStatus === 'declined' ? (
                                <PhoneMissed className="h-4 w-4 text-[#DC2626]" />
                              ) : msg.callKind === 'video' ? (
                                <Video className="h-4 w-4 text-[#0D7A6F]" />
                              ) : (
                                <PhoneIncoming className="h-4 w-4 text-[#0D7A6F]" />
                              )}
                              <span className="font-medium">
                                {msg.callKind === 'video' ? 'Video call' : 'Audio call'}
                              </span>
                              <span className="text-[#788292]">·</span>
                              <span className="font-mono text-[#5B6472] tabular-nums">
                                {msg.callStatus === 'declined'
                                  ? 'Declined'
                                  : msg.callStatus === 'missed'
                                    ? 'Missed'
                                    : formatCallDuration(msg.callDuration)}
                              </span>
                              <span className="text-[#788292]">·</span>
                              <span className="font-mono text-[#788292] tabular-nums">
                                {formatMessageTime(msg.createdAt)}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div
                            className={`group flex items-end gap-2 ${
                              isMine ? 'justify-end' : 'justify-start'
                            }`}
                          >
                            {!isMine && activeRoom.type === 'group' && (
                              <button
                                type="button"
                                onClick={() => {
                                  const mem = activeMembers.find((m) => m.uid === msg.senderId);
                                  if (mem) setSelectedFriend(mem);
                                }}
                                className="shrink-0 rounded-full"
                                aria-label={`View ${msg.senderName}'s profile`}
                              >
                                <Avatar
                                  name={msg.senderName}
                                  src={msg.senderPhoto}
                                  size="sm"
                                />
                              </button>
                            )}

                            {isMine && (
                              <div className="mb-1 hidden shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 sm:flex">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setReplyDraft({
                                      id: msg.id,
                                      senderName: msg.senderName,
                                      text:
                                        msg.type === 'youtube'
                                          ? msg.youtubeTitle || 'YouTube Video'
                                          : msg.type === 'voice'
                                            ? 'Voice message'
                                            : msg.text,
                                    })
                                  }
                                  className="flex h-8 w-8 items-center justify-center rounded-full text-[#788292] hover:bg-white hover:text-[#111827]"
                                  title="Reply"
                                  aria-label="Reply"
                                >
                                  <Reply className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteMessage(msg)}
                                  className="flex h-8 w-8 items-center justify-center rounded-full text-[#788292] hover:bg-[#FEF2F2] hover:text-[#DC2626]"
                                  title="Delete"
                                  aria-label="Delete message"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}

                            <div
                              className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 sm:max-w-[70%] ${
                                msg.type === 'youtube' ? 'w-full p-2 sm:w-[380px]' : ''
                              } ${
                                isMine
                                  ? 'rounded-br-md bg-[#0D7A6F] text-white'
                                  : 'rounded-bl-md border border-[#E4E7EC] bg-white text-[#111827]'
                              }`}
                            >
                              {!isMine && activeRoom.type === 'group' && (
                                <p className="mb-1 px-0.5 text-xs font-semibold text-[#0D7A6F]">
                                  {msg.senderName}
                                </p>
                              )}

                              {msg.replyToId && (
                                <div
                                  className={`mb-2 rounded-lg px-2.5 py-1.5 text-xs ${
                                    isMine
                                      ? 'bg-black/15 text-white/90'
                                      : 'bg-[#F5F6F8] text-[#5B6472]'
                                  }`}
                                >
                                  <p className="font-semibold">{msg.replyToSender}</p>
                                  <p className="truncate opacity-85">{msg.replyToText}</p>
                                </div>
                              )}

                              {msg.type === 'voice' ? (
                                <VoiceMessage
                                  roomId={activeRoom.id}
                                  messageId={msg.id}
                                  durationSec={msg.voiceDuration || 1}
                                  isMine={isMine}
                                />
                              ) : msg.type === 'youtube' && msg.youtubeId ? (
                                <div className="space-y-2">
                                  <YouTubeCard
                                    videoId={msg.youtubeId}
                                    title={msg.youtubeTitle}
                                    url={msg.youtubeUrl}
                                    isMine={isMine}
                                    onExpandPlayer={() =>
                                      setExpandedVideo({
                                        videoId: msg.youtubeId,
                                        title: msg.youtubeTitle || 'YouTube Video',
                                        url: msg.youtubeUrl,
                                        senderName: msg.senderName,
                                      })
                                    }
                                  />
                                  {msg.text && (
                                    <p className="whitespace-pre-wrap break-words px-1.5 text-sm leading-relaxed">
                                      {msg.text}
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                                  {msg.text}
                                </p>
                              )}

                              <div
                                className={`mt-1 flex items-center justify-end gap-1 font-mono text-[10px] tabular-nums ${
                                  isMine ? 'text-white/75' : 'text-[#788292]'
                                }`}
                              >
                                <span>{formatMessageTime(msg.createdAt)}</span>
                                {isMine && <Check className="h-3 w-3" />}
                              </div>
                            </div>

                            {!isMine && (
                              <button
                                type="button"
                                onClick={() =>
                                  setReplyDraft({
                                    id: msg.id,
                                    senderName: msg.senderName,
                                    text:
                                      msg.type === 'youtube'
                                        ? msg.youtubeTitle || 'YouTube Video'
                                        : msg.type === 'voice'
                                          ? 'Voice message'
                                          : msg.text,
                                  })
                                }
                                className="mb-1 hidden h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#788292] opacity-0 transition-opacity hover:bg-white hover:text-[#111827] group-hover:opacity-100 sm:flex"
                                title="Reply"
                                aria-label="Reply"
                              >
                                <Reply className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {/* Composer with text, YouTube link auto-detect & voice note recorder */}
            <div className="border-t border-[#E4E7EC] bg-white px-3 py-3 sm:px-5">
              <div className="mx-auto max-w-3xl">
                {replyDraft && (
                  <div className="mb-2 flex items-center justify-between gap-3 rounded-xl bg-[#F5F6F8] px-3.5 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0D7A6F]">
                        Replying to {replyDraft.senderName}
                      </p>
                      <p className="truncate text-[#5B6472]">{replyDraft.text}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyDraft(null)}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#5B6472] hover:bg-[#E4E7EC]"
                      aria-label="Cancel reply"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {detectedYouTube && !isRecording && (
                  <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-[#DC2626]/20 bg-[#FEF2F2] px-3.5 py-2 text-xs text-[#991B1B]">
                    <span className="flex items-center gap-2 truncate font-medium">
                      <Youtube className="h-4 w-4 shrink-0 text-[#DC2626]" />
                      YouTube video detected — will send as an interactive player
                    </span>
                    <span className="shrink-0 font-mono tabular-nums opacity-80">
                      {detectedYouTube.videoId}
                    </span>
                  </div>
                )}

                {isRecording ? (
                  <div className="flex items-center gap-3 rounded-xl border border-[#DC2626]/25 bg-[#FEF2F2] px-3.5 py-2">
                    <button
                      type="button"
                      onClick={handleCancelRecording}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#DC2626] transition-colors hover:bg-[#FEE2E2]"
                      title="Cancel recording"
                      aria-label="Cancel recording"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>

                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-[#DC2626]" />
                      <span className="font-mono text-sm font-semibold text-[#991B1B] tabular-nums">
                        {formatCallDuration(recordingSec)}
                      </span>
                      <span className="truncate text-xs text-[#991B1B]/80">
                        Recording voice message (max {MAX_VOICE_SECONDS}s)
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleStopAndSendRecording}
                      className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0D7A6F] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#0A6158]"
                    >
                      <Send className="h-4 w-4" />
                      Send
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={handleSendComposer}
                    className="flex items-end gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => setVideoShareOpen(true)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] text-[#DC2626] transition-colors hover:bg-[#FEF2F2]"
                      title="Share YouTube link"
                      aria-label="Share YouTube link"
                    >
                      <Youtube className="h-5 w-5" />
                    </button>

                    <textarea
                      ref={composerRef}
                      rows={1}
                      maxLength={2000}
                      value={composerText}
                      onChange={(e) => setComposerText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          void handleSendComposer();
                        }
                      }}
                      placeholder={
                        sendingVoice
                          ? 'Sending voice message...'
                          : 'Message or paste a YouTube link...'
                      }
                      disabled={sendingVoice}
                      className="max-h-32 min-h-[44px] flex-1 resize-none rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-4 py-2.5 text-sm leading-snug text-[#111827] placeholder:text-[#788292] focus:border-[#0D7A6F] focus:bg-white focus:outline-none disabled:opacity-60"
                    />

                    {composerText.trim() ? (
                      <button
                        type="submit"
                        disabled={sending}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0D7A6F] text-white transition-colors hover:bg-[#0A6158] disabled:cursor-not-allowed disabled:opacity-45"
                        aria-label="Send message"
                        title="Send"
                      >
                        <Send className="h-5 w-5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleStartRecording()}
                        disabled={sendingVoice}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0D7A6F] text-white transition-colors hover:bg-[#0A6158] disabled:opacity-50"
                        aria-label="Record voice message"
                        title="Record voice message"
                      >
                        <Mic className="h-5 w-5" />
                      </button>
                    )}
                  </form>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      {/* RIGHT DRAWER */}
      {infoDrawerOpen && activeRoom && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/40 lg:hidden"
            onClick={() => setInfoDrawerOpen(false)}
          />
          <div className="fixed inset-y-0 right-0 z-50 w-full max-w-[320px] lg:static lg:z-auto lg:block">
            <ChatRoomInfoDrawer
              room={activeRoom}
              currentUid={profile.uid}
              members={activeMembers}
              messages={messages}
              personalInviteCode={profile.inviteCode}
              onClose={() => setInfoDrawerOpen(false)}
              onPlayVideo={(vid) => setExpandedVideo(vid)}
              onOpenInvite={(tab) => setInviteModalState({ open: true, tab })}
              onSelectMember={(member) => setSelectedFriend(member)}
              onRenameGroup={handleRenameGroup}
              onNotify={pushToast}
            />
          </div>
        </>
      )}

      {/* Modals */}
      {inviteModalState.open && (
        <InviteModal
          profile={profile}
          activeRoom={activeRoom}
          initialTab={inviteModalState.tab}
          onClose={() => setInviteModalState((s) => ({ ...s, open: false }))}
          onAcceptCode={handleAcceptInviteCode}
          onNotify={pushToast}
        />
      )}

      {groupModalOpen && (
        <GroupCreateModal
          onClose={() => setGroupModalOpen(false)}
          onCreate={handleCreateGroup}
        />
      )}

      {videoShareOpen && activeRoom && (
        <ShareVideoModal
          onClose={() => setVideoShareOpen(false)}
          onSend={handleSendYouTubeModal}
        />
      )}

      {profileModalOpen && (
        <ProfileModal
          profile={profile}
          directCount={directCount}
          groupCount={groupCount}
          onClose={() => setProfileModalOpen(false)}
          onSave={handleSaveProfile}
          onSignOut={handleSignOut}
          onNotify={pushToast}
        />
      )}

      {selectedFriend && activeRoom && (
        <FriendProfileModal
          member={selectedFriend}
          roomLabel={activeRoom.type === 'group' ? activeRoom.name : 'Direct Message'}
          onClose={() => setSelectedFriend(null)}
          onStartAudioCall={() => void handleStartCall('audio')}
          onStartVideoCall={() => void handleStartCall('video')}
        />
      )}

      {expandedVideo && (
        <WatchPlayerModal
          video={expandedVideo}
          onClose={() => setExpandedVideo(null)}
        />
      )}

      {/* Toast notifications */}
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed bottom-20 left-1/2 z-50 flex w-full max-w-sm -translate-x-1/2 flex-col gap-2 px-4 lg:bottom-6">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`rounded-xl px-4 py-2.5 text-center text-sm font-medium text-white shadow-lg ${
                toast.tone === 'error'
                  ? 'bg-[#DC2626]'
                  : toast.tone === 'success'
                    ? 'bg-[#0A6158]'
                    : 'bg-[#111827]'
              }`}
            >
              {toast.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ChatMeWorkspace />
    </ErrorBoundary>
  );
}
