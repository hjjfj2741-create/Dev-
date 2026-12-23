import type { Timestamp } from 'firebase/firestore';

export type RoomType = 'direct' | 'group';
export type MessageType = 'text' | 'youtube' | 'voice' | 'call' | 'system';
export type CallType = 'audio' | 'video';
export type ActiveCallType = 'none' | 'audio' | 'video';
export type CallStatus = 'ringing' | 'active' | 'ended' | 'declined';
export type CallMessageStatus = 'none' | 'completed' | 'missed' | 'declined';

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  email: string;
  inviteCode: string;
  bio: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface InviteDoc {
  code: string;
  type: 'direct' | 'room';
  creatorId: string;
  creatorName: string;
  creatorPhoto: string;
  roomId: string;
  roomName: string;
  createdAt?: Timestamp;
}

export interface RoomDoc {
  id: string;
  type: RoomType;
  name: string;
  creatorId: string;
  inviteCode: string;
  memberIds: string[];
  lastMessageText: string;
  lastMessageType: MessageType;
  lastMessageSenderId: string;
  lastMessageAt?: Timestamp;
  activeCallId: string;
  activeCallType: ActiveCallType;
  activeCallBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RoomMemberDoc {
  uid: string;
  displayName: string;
  photoURL: string;
  role: 'owner' | 'member';
  joinedAt?: Timestamp;
}

export interface MessageDoc {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderPhoto: string;
  type: MessageType;
  text: string;
  youtubeId: string;
  youtubeUrl: string;
  youtubeTitle: string;
  voiceDuration: number;
  voiceMime: string;
  replyToId: string;
  replyToText: string;
  replyToSender: string;
  callDuration: number;
  callKind: ActiveCallType;
  callStatus: CallMessageStatus;
  createdAt?: Timestamp;
}

export interface VoiceClipDoc {
  id: string;
  roomId: string;
  senderId: string;
  mimeType: string;
  durationSec: number;
  audioData: string;
  createdAt?: Timestamp;
}

export interface CallSignalDoc {
  id: string;
  roomId: string;
  callerId: string;
  callerName: string;
  callerPhoto: string;
  calleeId: string;
  type: CallType;
  status: CallStatus;
  offerSdp: string;
  offerType: string;
  answerSdp: string;
  answerType: string;
  durationSec: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ReplyDraft {
  id: string;
  senderName: string;
  text: string;
}

export interface ActiveVideoItem {
  videoId: string;
  title: string;
  url: string;
  senderName: string;
}

export interface ToastItem {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}
