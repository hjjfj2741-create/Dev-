import type { User } from 'firebase/auth';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from './firebase';
import { generateDocId, generateInviteCode, safeClamp } from './format';
import type {
  ActiveCallType,
  CallMessageStatus,
  InviteDoc,
  MessageType,
  ReplyDraft,
  RoomDoc,
  RoomMemberDoc,
  UserProfile,
  VoiceClipDoc,
} from '../types/chat';

function cleanName(raw: string | null | undefined): string {
  const trimmed = (raw ?? '').trim().slice(0, 80);
  return trimmed || 'Friend';
}

function cleanPhoto(raw: string | null | undefined): string {
  return (raw ?? '').trim().slice(0, 500);
}

// In-memory cache for fetched voice note clips to avoid repeated Firestore reads
const voiceClipCache = new Map<string, VoiceClipDoc>();

export async function ensureUserProfileAndInvite(user: User): Promise<UserProfile> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  if (existingSnap.exists()) {
    const profile = existingSnap.data() as UserProfile;
    const inviteRef = doc(db, 'invites', profile.inviteCode);
    try {
      const inviteSnap = await getDoc(inviteRef);
      if (!inviteSnap.exists()) {
        const batch = writeBatch(db);
        batch.set(inviteRef, {
          code: profile.inviteCode,
          type: 'direct',
          creatorId: profile.uid,
          creatorName: cleanName(profile.displayName),
          creatorPhoto: cleanPhoto(profile.photoURL),
          roomId: '',
          roomName: '',
          createdAt: serverTimestamp(),
        });
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `invites/${profile.inviteCode}`);
    }
    return profile;
  }

  const inviteCode = generateInviteCode(8);
  const email = (user.email ?? '').trim().slice(0, 160);
  const displayName = cleanName(user.displayName || email.split('@')[0]);
  const photoURL = cleanPhoto(user.photoURL);

  const profileData = {
    uid: user.uid,
    displayName,
    photoURL,
    email,
    inviteCode,
    bio: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const inviteData = {
    code: inviteCode,
    type: 'direct' as const,
    creatorId: user.uid,
    creatorName: displayName,
    creatorPhoto: photoURL,
    roomId: '',
    roomName: '',
    createdAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(userRef, profileData);
  batch.set(doc(db, 'invites', inviteCode), inviteData);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  return {
    uid: user.uid,
    displayName,
    photoURL,
    email,
    inviteCode,
    bio: '',
  };
}

export async function updateUserProfile(
  profile: UserProfile,
  displayName: string,
  bio: string,
): Promise<UserProfile> {
  const safeName = cleanName(displayName);
  const safeBio = safeClamp(bio, 160);
  const userPath = `users/${profile.uid}`;
  const invitePath = `invites/${profile.inviteCode}`;

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', profile.uid), {
    displayName: safeName,
    bio: safeBio,
    photoURL: cleanPhoto(profile.photoURL),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'invites', profile.inviteCode), {
    creatorName: safeName,
    creatorPhoto: cleanPhoto(profile.photoURL),
    roomName: '',
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${userPath} & ${invitePath}`);
  }

  return {
    ...profile,
    displayName: safeName,
    bio: safeBio,
  };
}

export async function fetchInvitePreview(rawCode: string): Promise<InviteDoc | null> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (code.length < 6 || code.length > 64) return null;

  try {
    const snap = await getDoc(doc(db, 'invites', code));
    if (!snap.exists()) return null;
    return snap.data() as InviteDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `invites/${code}`);
  }
}

export async function createGroupRoom(
  groupName: string,
  profile: UserProfile,
): Promise<RoomDoc> {
  const safeName = safeClamp(groupName, 80) || 'New Group';
  const roomId = generateDocId('grp');
  const inviteCode = generateInviteCode(8);

  const batch = writeBatch(db);

  const roomRef = doc(db, 'rooms', roomId);
  batch.set(roomRef, {
    id: roomId,
    type: 'group',
    name: safeName,
    creatorId: profile.uid,
    inviteCode,
    memberIds: [profile.uid],
    lastMessageText: `${profile.displayName} created the group`,
    lastMessageType: 'system',
    lastMessageSenderId: profile.uid,
    lastMessageAt: serverTimestamp(),
    activeCallId: '',
    activeCallType: 'none',
    activeCallBy: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'invites', inviteCode), {
    code: inviteCode,
    type: 'room',
    creatorId: profile.uid,
    creatorName: cleanName(profile.displayName),
    creatorPhoto: cleanPhoto(profile.photoURL),
    roomId,
    roomName: safeName,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'rooms', roomId, 'members', profile.uid), {
    uid: profile.uid,
    displayName: cleanName(profile.displayName),
    photoURL: cleanPhoto(profile.photoURL),
    role: 'owner',
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rooms/${roomId}`);
  }

  await sendMessage(roomId, profile, {
    type: 'system',
    text: `${profile.displayName} created "${safeName}". Share the group invite link to add friends.`,
  }).catch(() => {});

  return {
    id: roomId,
    type: 'group',
    name: safeName,
    creatorId: profile.uid,
    inviteCode,
    memberIds: [profile.uid],
    lastMessageText: `${profile.displayName} created the group`,
    lastMessageType: 'system',
    lastMessageSenderId: profile.uid,
    activeCallId: '',
    activeCallType: 'none',
    activeCallBy: '',
  };
}

export interface AcceptInviteResult {
  roomId: string;
  alreadyMember: boolean;
  label: string;
}

export async function acceptInviteByCode(
  rawCode: string,
  profile: UserProfile,
  existingRooms: RoomDoc[],
): Promise<AcceptInviteResult> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (code.length < 6) {
    throw new Error('Please enter a valid invite code (at least 6 characters).');
  }

  if (code === profile.inviteCode) {
    throw new Error("That's your own invite code. Enter a friend's code instead.");
  }

  const invite = await fetchInvitePreview(code);
  if (!invite) {
    throw new Error('Invite code not found. Please check the code and try again.');
  }

  if (invite.type === 'direct') {
    if (invite.creatorId === profile.uid) {
      throw new Error("That's your own invite code.");
    }

    const sorted = [profile.uid, invite.creatorId].sort();
    const dmRoomId = `dm_${sorted[0]}_${sorted[1]}`;

    if (existingRooms.some((r) => r.id === dmRoomId)) {
      return { roomId: dmRoomId, alreadyMember: true, label: invite.creatorName };
    }

    const roomRef = doc(db, 'rooms', dmRoomId);
    let roomSnap;
    try {
      roomSnap = await getDoc(roomRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `rooms/${dmRoomId}`);
    }

    if (roomSnap.exists()) {
      return { roomId: dmRoomId, alreadyMember: true, label: invite.creatorName };
    }

    const batch = writeBatch(db);

    batch.set(roomRef, {
      id: dmRoomId,
      type: 'direct',
      name: cleanName(invite.creatorName),
      creatorId: profile.uid,
      inviteCode: invite.code,
      memberIds: [sorted[0], sorted[1]],
      lastMessageText: `${profile.displayName} started the chat`,
      lastMessageType: 'system',
      lastMessageSenderId: profile.uid,
      lastMessageAt: serverTimestamp(),
      activeCallId: '',
      activeCallType: 'none',
      activeCallBy: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'rooms', dmRoomId, 'members', profile.uid), {
      uid: profile.uid,
      displayName: cleanName(profile.displayName),
      photoURL: cleanPhoto(profile.photoURL),
      role: 'owner',
      joinedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'rooms', dmRoomId, 'members', invite.creatorId), {
      uid: invite.creatorId,
      displayName: cleanName(invite.creatorName),
      photoURL: cleanPhoto(invite.creatorPhoto),
      role: 'member',
      joinedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `rooms/${dmRoomId}`);
    }

    await sendMessage(dmRoomId, profile, {
      type: 'system',
      text: `${profile.displayName} and ${invite.creatorName} are now connected. Send a message, voice note, call, or YouTube link.`,
    }).catch(() => {});

    return { roomId: dmRoomId, alreadyMember: false, label: invite.creatorName };
  }

  // Group room invite
  const roomId = invite.roomId;
  if (!roomId) {
    throw new Error('This group invite is no longer valid.');
  }

  const existing = existingRooms.find((r) => r.id === roomId);
  if (existing) {
    return { roomId, alreadyMember: true, label: existing.name };
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'rooms', roomId), {
    memberIds: arrayUnion(profile.uid),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'rooms', roomId, 'members', profile.uid), {
    uid: profile.uid,
    displayName: cleanName(profile.displayName),
    photoURL: cleanPhoto(profile.photoURL),
    role: 'member',
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg.includes('permission') || msg.includes('PERMISSION_DENIED')) {
      throw new Error('This group is full (max 10 members) or the invite link is invalid.');
    }
    handleFirestoreError(error, OperationType.WRITE, `rooms/${roomId}`);
  }

  await sendMessage(roomId, profile, {
    type: 'system',
    text: `${profile.displayName} joined the group.`,
  }).catch(() => {});

  return { roomId, alreadyMember: false, label: invite.roomName || 'Group' };
}

export async function loadRoomMembers(roomId: string): Promise<RoomMemberDoc[]> {
  const path = `rooms/${roomId}/members`;
  try {
    const snap = await getDocs(query(collection(db, path), limit(15)));
    return snap.docs.map((d) => d.data() as RoomMemberDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface SendMessageInput {
  type: MessageType;
  text: string;
  youtubeId?: string;
  youtubeUrl?: string;
  youtubeTitle?: string;
  voiceDuration?: number;
  voiceMime?: string;
  replyTo?: ReplyDraft | null;
  callDuration?: number;
  callKind?: ActiveCallType;
  callStatus?: CallMessageStatus;
}

export async function sendMessage(
  roomId: string,
  profile: UserProfile,
  input: SendMessageInput,
): Promise<string> {
  const messageId = generateDocId('msg');
  const safeText = safeClamp(input.text, 2000);
  const ytId = (input.youtubeId ?? '').trim().slice(0, 20);
  const ytUrl = (input.youtubeUrl ?? '').trim().slice(0, 300);
  const ytTitle = safeClamp(input.youtubeTitle ?? '', 150);

  let preview = safeText.slice(0, 140);
  if (input.type === 'youtube') {
    preview = ytTitle ? `YouTube: ${ytTitle}`.slice(0, 140) : 'Shared a YouTube video';
  } else if (input.type === 'voice') {
    const secs = Math.max(1, Math.round(input.voiceDuration ?? 0));
    preview = `Voice message (0:${String(secs % 60).padStart(2, '0')})`;
  } else if (input.type === 'call') {
    preview = input.callKind === 'video' ? 'Video call' : 'Voice call';
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'rooms', roomId, 'messages', messageId), {
    id: messageId,
    roomId,
    senderId: profile.uid,
    senderName: cleanName(profile.displayName),
    senderPhoto: cleanPhoto(profile.photoURL),
    type: input.type,
    text: safeText,
    youtubeId: ytId,
    youtubeUrl: ytUrl,
    youtubeTitle: ytTitle,
    voiceDuration: Math.max(0, Math.min(120, Number((input.voiceDuration ?? 0).toFixed(1)))),
    voiceMime: (input.voiceMime ?? '').slice(0, 64),
    replyToId: (input.replyTo?.id ?? '').slice(0, 128),
    replyToText: safeClamp(input.replyTo?.text ?? '', 160),
    replyToSender: safeClamp(input.replyTo?.senderName ?? '', 80),
    callDuration: Math.max(0, Math.min(86400, Math.floor(input.callDuration ?? 0))),
    callKind: input.callKind ?? 'none',
    callStatus: input.callStatus ?? 'none',
    createdAt: serverTimestamp(),
  });

  batch.update(doc(db, 'rooms', roomId), {
    lastMessageText: preview.slice(0, 160),
    lastMessageType: input.type,
    lastMessageSenderId: profile.uid,
    lastMessageAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rooms/${roomId}/messages/${messageId}`);
  }

  return messageId;
}

/**
 * Stores compressed audio payload in /rooms/{roomId}/voices/{messageId} and
 * creates the lightweight message metadata atomically in one batch.
 */
export async function sendVoiceMessage(
  roomId: string,
  profile: UserProfile,
  payload: {
    audioDataUrl: string;
    mimeType: string;
    durationSec: number;
    replyTo?: ReplyDraft | null;
  },
): Promise<string> {
  if (payload.audioDataUrl.length > 450000) {
    throw new Error('Voice message is too large. Please keep recordings under 45 seconds.');
  }

  const safeMime = (payload.mimeType || 'audio/webm').split(';')[0].trim().slice(0, 64);
  const safeDuration = Math.max(0.5, Math.min(120, Number(payload.durationSec.toFixed(1))));
  const messageId = generateDocId('msg');

  const mins = Math.floor(safeDuration / 60);
  const secs = Math.floor(safeDuration % 60);
  const preview = `Voice message (${mins}:${String(secs).padStart(2, '0')})`;

  const batch = writeBatch(db);
  batch.set(doc(db, 'rooms', roomId, 'voices', messageId), {
    id: messageId,
    roomId,
    senderId: profile.uid,
    mimeType: safeMime,
    durationSec: safeDuration,
    audioData: payload.audioDataUrl,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(db, 'rooms', roomId, 'messages', messageId), {
    id: messageId,
    roomId,
    senderId: profile.uid,
    senderName: cleanName(profile.displayName),
    senderPhoto: cleanPhoto(profile.photoURL),
    type: 'voice',
    text: '',
    youtubeId: '',
    youtubeUrl: '',
    youtubeTitle: '',
    voiceDuration: safeDuration,
    voiceMime: safeMime,
    replyToId: (payload.replyTo?.id ?? '').slice(0, 128),
    replyToText: safeClamp(payload.replyTo?.text ?? '', 160),
    replyToSender: safeClamp(payload.replyTo?.senderName ?? '', 80),
    callDuration: 0,
    callKind: 'none',
    callStatus: 'none',
    createdAt: serverTimestamp(),
  });

  batch.update(doc(db, 'rooms', roomId), {
    lastMessageText: preview,
    lastMessageType: 'voice',
    lastMessageSenderId: profile.uid,
    lastMessageAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rooms/${roomId}/voices/${messageId}`);
  }

  voiceClipCache.set(`${roomId}_${messageId}`, {
    id: messageId,
    roomId,
    senderId: profile.uid,
    mimeType: safeMime,
    durationSec: safeDuration,
    audioData: payload.audioDataUrl,
  });

  return messageId;
}

export async function fetchVoiceClip(
  roomId: string,
  messageId: string,
): Promise<VoiceClipDoc | null> {
  const cacheKey = `${roomId}_${messageId}`;
  const cached = voiceClipCache.get(cacheKey);
  if (cached) return cached;

  const path = `rooms/${roomId}/voices/${messageId}`;
  try {
    const snap = await getDoc(doc(db, 'rooms', roomId, 'voices', messageId));
    if (!snap.exists()) return null;
    const clip = snap.data() as VoiceClipDoc;
    voiceClipCache.set(cacheKey, clip);
    return clip;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function deleteMessage(
  roomId: string,
  messageId: string,
  isVoice = false,
): Promise<void> {
  const path = `rooms/${roomId}/messages/${messageId}`;
  try {
    if (isVoice) {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'rooms', roomId, 'messages', messageId));
      batch.delete(doc(db, 'rooms', roomId, 'voices', messageId));
      await batch.commit();
      voiceClipCache.delete(`${roomId}_${messageId}`);
    } else {
      await deleteDoc(doc(db, 'rooms', roomId, 'messages', messageId));
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearRoomActiveCall(roomId: string): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      activeCallId: '',
      activeCallType: 'none',
      activeCallBy: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function renameGroupRoom(roomId: string, newName: string): Promise<void> {
  const safeName = safeClamp(newName, 80);
  if (!safeName) return;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      name: safeName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}`);
  }
}
