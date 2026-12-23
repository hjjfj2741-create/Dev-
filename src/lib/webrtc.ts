import {
  addDoc,
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from './firebase';
import { generateDocId } from './format';
import type { CallSignalDoc, CallType, UserProfile } from '../types/chat';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 6,
};

export interface CallSession {
  roomId: string;
  callId: string;
  callType: CallType;
  role: 'caller' | 'callee';
  facingMode: 'user' | 'environment';
  pc: RTCPeerConnection;
  localStream: MediaStream | null;
  remoteStream: MediaStream;
  unsubscribers: Unsubscribe[];
}

export interface CallCallbacks {
  onRemoteStream: (stream: MediaStream) => void;
  onStatusChange: (status: CallSignalDoc['status']) => void;
  onEndedRemotely: (reason: 'ended' | 'declined') => void;
  onConnectionState?: (state: RTCPeerConnectionState) => void;
}

async function acquireMedia(
  callType: CallType,
  facingMode: 'user' | 'environment' = 'user',
): Promise<MediaStream | null> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return null;
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: callType === 'video' ? { facingMode } : false,
    });
  } catch {
    if (callType === 'video') {
      try {
        return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function switchCallCamera(session: CallSession): Promise<MediaStream | null> {
  if (session.callType !== 'video' || !navigator.mediaDevices?.getUserMedia) {
    return null;
  }
  const nextFacing: 'user' | 'environment' =
    session.facingMode === 'user' ? 'environment' : 'user';
  try {
    const newStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: nextFacing },
      audio: false,
    });
    const newTrack = newStream.getVideoTracks()[0];
    if (!newTrack) return null;

    const sender = session.pc.getSenders().find((s) => s.track?.kind === 'video');
    if (sender) {
      await sender.replaceTrack(newTrack);
    }

    if (session.localStream) {
      session.localStream.getVideoTracks().forEach((oldTrack) => {
        oldTrack.stop();
        session.localStream?.removeTrack(oldTrack);
      });
      session.localStream.addTrack(newTrack);
    } else {
      session.localStream = newStream;
    }

    session.facingMode = nextFacing;
    return session.localStream;
  } catch {
    return null;
  }
}

export async function startOutgoingCall(
  roomId: string,
  caller: UserProfile,
  callType: CallType,
  callbacks: CallCallbacks,
): Promise<{ session: CallSession; hasLocalMedia: boolean }> {
  const localStream = await acquireMedia(callType, 'user');
  const remoteStream = new MediaStream();
  const pc = new RTCPeerConnection(RTC_CONFIG);

  if (localStream) {
    localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
  } else {
    pc.addTransceiver('audio', { direction: 'recvonly' });
    if (callType === 'video') {
      pc.addTransceiver('video', { direction: 'recvonly' });
    }
  }

  pc.ontrack = (event) => {
    event.streams[0]?.getTracks().forEach((track) => {
      remoteStream.addTrack(track);
    });
    callbacks.onRemoteStream(remoteStream);
  };

  pc.onconnectionstatechange = () => {
    callbacks.onConnectionState?.(pc.connectionState);
  };

  const callId = generateDocId('call');
  const callRef = doc(db, 'rooms', roomId, 'calls', callId);
  const offerCandidatesCol = collection(db, 'rooms', roomId, 'calls', callId, 'offerCandidates');
  const answerCandidatesCol = collection(db, 'rooms', roomId, 'calls', callId, 'answerCandidates');

  pc.onicecandidate = (event) => {
    if (!event.candidate) return;
    const json = event.candidate.toJSON();
    void addDoc(offerCandidatesCol, {
      senderId: caller.uid,
      candidate: (json.candidate ?? '').slice(0, 2048),
      sdpMid: (json.sdpMid ?? '').slice(0, 64),
      sdpMLineIndex: typeof json.sdpMLineIndex === 'number' ? json.sdpMLineIndex : 0,
      createdAt: serverTimestamp(),
    }).catch((err) => {
      console.error('ICE candidate write failed', err);
    });
  };

  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);

  const batch = writeBatch(db);
  batch.set(callRef, {
    id: callId,
    roomId,
    callerId: caller.uid,
    callerName: caller.displayName.slice(0, 80),
    callerPhoto: caller.photoURL.slice(0, 500),
    calleeId: '',
    type: callType,
    status: 'ringing',
    offerSdp: (offer.sdp ?? '').slice(0, 65536),
    offerType: (offer.type ?? 'offer').slice(0, 20),
    answerSdp: '',
    answerType: '',
    durationSec: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'rooms', roomId), {
    activeCallId: callId,
    activeCallType: callType,
    activeCallBy: caller.uid,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    pc.close();
    localStream?.getTracks().forEach((t) => t.stop());
    handleFirestoreError(error, OperationType.WRITE, `rooms/${roomId}/calls/${callId}`);
  }

  const unsubscribers: Unsubscribe[] = [];

  const unsubCall = onSnapshot(
    callRef,
    (snapshot) => {
      const data = snapshot.data() as CallSignalDoc | undefined;
      if (!data) return;

      if (data.status === 'active' && data.answerSdp && !pc.currentRemoteDescription) {
        const answerDesc = new RTCSessionDescription({
          type: (data.answerType as RTCSdpType) || 'answer',
          sdp: data.answerSdp,
        });
        void pc.setRemoteDescription(answerDesc).catch((err) => {
          console.error('setRemoteDescription error', err);
        });
      }

      callbacks.onStatusChange(data.status);

      if (data.status === 'declined' || data.status === 'ended') {
        callbacks.onEndedRemotely(data.status);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, `rooms/${roomId}/calls/${callId}`);
    },
  );
  unsubscribers.push(unsubCall);

  const unsubCandidates = onSnapshot(
    query(answerCandidatesCol, limit(100)),
    (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const d = change.doc.data();
          if (d.candidate) {
            const candidate = new RTCIceCandidate({
              candidate: d.candidate,
              sdpMid: d.sdpMid || null,
              sdpMLineIndex: d.sdpMLineIndex ?? 0,
            });
            void pc.addIceCandidate(candidate).catch(() => {});
          }
        }
      });
    },
    (error) => {
      console.error('answerCandidates listener error', error);
    },
  );
  unsubscribers.push(unsubCandidates);

  return {
    session: {
      roomId,
      callId,
      callType,
      role: 'caller',
      facingMode: 'user',
      pc,
      localStream,
      remoteStream,
      unsubscribers,
    },
    hasLocalMedia: Boolean(localStream),
  };
}

export async function answerIncomingCall(
  roomId: string,
  callId: string,
  callee: UserProfile,
  callType: CallType,
  callbacks: CallCallbacks,
): Promise<{ session: CallSession; hasLocalMedia: boolean }> {
  const callRef = doc(db, 'rooms', roomId, 'calls', callId);
  let callSnap;
  try {
    callSnap = await getDoc(callRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `rooms/${roomId}/calls/${callId}`);
  }

  if (!callSnap.exists()) {
    throw new Error('This call is no longer available.');
  }

  const callData = callSnap.data() as CallSignalDoc;
  if (callData.status !== 'ringing') {
    throw new Error('This call has already ended.');
  }

  const localStream = await acquireMedia(callType, 'user');
  const remoteStream = new MediaStream();
  const pc = new RTCPeerConnection(RTC_CONFIG);

  if (localStream) {
    localStream.getTracks().forEach((track) => pc.addTrack(track, localStream));
  } else {
    pc.addTransceiver('audio', { direction: 'recvonly' });
    if (callType === 'video') {
      pc.addTransceiver('video', { direction: 'recvonly' });
    }
  }

  pc.ontrack = (event) => {
    event.streams[0]?.getTracks().forEach((track) => {
      remoteStream.addTrack(track);
    });
    callbacks.onRemoteStream(remoteStream);
  };

  pc.onconnectionstatechange = () => {
    callbacks.onConnectionState?.(pc.connectionState);
  };

  const offerCandidatesCol = collection(db, 'rooms', roomId, 'calls', callId, 'offerCandidates');
  const answerCandidatesCol = collection(db, 'rooms', roomId, 'calls', callId, 'answerCandidates');

  pc.onicecandidate = (event) => {
    if (!event.candidate) return;
    const json = event.candidate.toJSON();
    void addDoc(answerCandidatesCol, {
      senderId: callee.uid,
      candidate: (json.candidate ?? '').slice(0, 2048),
      sdpMid: (json.sdpMid ?? '').slice(0, 64),
      sdpMLineIndex: typeof json.sdpMLineIndex === 'number' ? json.sdpMLineIndex : 0,
      createdAt: serverTimestamp(),
    }).catch((err) => {
      console.error('ICE candidate write failed', err);
    });
  };

  await pc.setRemoteDescription(
    new RTCSessionDescription({
      type: (callData.offerType as RTCSdpType) || 'offer',
      sdp: callData.offerSdp,
    }),
  );

  const answer = await pc.createAnswer();
  await pc.setLocalDescription(answer);

  try {
    await updateDoc(callRef, {
      calleeId: callee.uid,
      answerSdp: (answer.sdp ?? '').slice(0, 65536),
      answerType: (answer.type ?? 'answer').slice(0, 20),
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    pc.close();
    localStream?.getTracks().forEach((t) => t.stop());
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}/calls/${callId}`);
  }

  callbacks.onStatusChange('active');

  const unsubscribers: Unsubscribe[] = [];

  const unsubCall = onSnapshot(
    callRef,
    (snapshot) => {
      const data = snapshot.data() as CallSignalDoc | undefined;
      if (!data) return;
      callbacks.onStatusChange(data.status);
      if (data.status === 'ended' || data.status === 'declined') {
        callbacks.onEndedRemotely(data.status);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, `rooms/${roomId}/calls/${callId}`);
    },
  );
  unsubscribers.push(unsubCall);

  const unsubCandidates = onSnapshot(
    query(offerCandidatesCol, limit(100)),
    (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const d = change.doc.data();
          if (d.candidate) {
            const candidate = new RTCIceCandidate({
              candidate: d.candidate,
              sdpMid: d.sdpMid || null,
              sdpMLineIndex: d.sdpMLineIndex ?? 0,
            });
            void pc.addIceCandidate(candidate).catch(() => {});
          }
        }
      });
    },
    (error) => {
      console.error('offerCandidates listener error', error);
    },
  );
  unsubscribers.push(unsubCandidates);

  return {
    session: {
      roomId,
      callId,
      callType,
      role: 'callee',
      facingMode: 'user',
      pc,
      localStream,
      remoteStream,
      unsubscribers,
    },
    hasLocalMedia: Boolean(localStream),
  };
}

export async function declineIncomingCall(roomId: string, callId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'rooms', roomId, 'calls', callId), {
    status: 'declined',
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'rooms', roomId), {
    activeCallId: '',
    activeCallType: 'none',
    activeCallBy: '',
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    console.warn('Decline call ignored:', error);
  }
}

export async function endActiveCall(
  session: CallSession,
  durationSec: number,
  writeRemote = true,
): Promise<void> {
  session.unsubscribers.forEach((unsub) => unsub());
  session.localStream?.getTracks().forEach((t) => t.stop());
  try {
    session.pc.close();
  } catch {
    // Already closed
  }

  if (!writeRemote) return;

  const batch = writeBatch(db);
  batch.update(doc(db, 'rooms', session.roomId, 'calls', session.callId), {
    status: 'ended',
    durationSec: Math.max(0, Math.min(86400, Math.floor(durationSec))),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'rooms', session.roomId), {
    activeCallId: '',
    activeCallType: 'none',
    activeCallBy: '',
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    console.warn('End call update ignored:', error);
  }
}
