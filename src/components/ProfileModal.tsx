import { useState } from 'react';
import {
  Check,
  Copy,
  LogOut,
  MessageSquare,
  Phone,
  Video,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar';
import type { RoomMemberDoc, UserProfile } from '../types/chat';

interface ProfileModalProps {
  profile: UserProfile;
  directCount: number;
  groupCount: number;
  onClose: () => void;
  onSave: (displayName: string, bio: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onNotify: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

export function ProfileModal({
  profile,
  directCount,
  groupCount,
  onClose,
  onSave,
  onSignOut,
  onNotify,
}: ProfileModalProps) {
  const [name, setName] = useState(profile.displayName);
  const [bio, setBio] = useState(profile.bio);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(profile.inviteCode);
      setCopied(true);
      onNotify('Invite code copied to clipboard.', 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Could not copy invite code.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave(name.trim(), bio.trim());
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-t-3xl border border-[#E4E7EC] bg-white p-6 shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E4E7EC] sm:hidden" />
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#111827]">My Profile</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#5B6472] transition-colors hover:bg-[#F1F3F6]"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 flex items-center gap-4">
          <Avatar name={profile.displayName} src={profile.photoURL} size="lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base font-semibold text-[#111827]">
              {profile.displayName}
            </p>
            <p className="truncate text-sm text-[#5B6472]">{profile.email}</p>
            <p className="mt-1 text-xs text-[#788292] tabular-nums">
              {directCount} Direct {directCount === 1 ? 'Chat' : 'Chats'} · {groupCount}{' '}
              {groupCount === 1 ? 'Group' : 'Groups'}
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between rounded-xl bg-[#F5F6F8] px-4 py-3">
          <div>
            <p className="text-xs text-[#5B6472]">Personal Invite Code</p>
            <p className="font-mono text-sm font-semibold tracking-wider text-[#111827] tabular-nums">
              {profile.inviteCode}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyCode}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:bg-[#F1F3F6]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#0D7A6F]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="profile-name" className="block text-sm font-medium text-[#111827]">
              Display Name
            </label>
            <input
              id="profile-name"
              type="text"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-4 py-2.5 text-sm text-[#111827] focus:border-[#0D7A6F] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="profile-bio" className="block text-sm font-medium text-[#111827]">
              Bio
            </label>
            <input
              id="profile-bio"
              type="text"
              maxLength={140}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Hey there, I'm on Chat Me!"
              className="mt-1.5 w-full rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-4 py-2.5 text-sm text-[#111827] placeholder:text-[#788292] focus:border-[#0D7A6F] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between border-t border-[#E4E7EC] pt-4">
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-[#DC2626] transition-colors hover:bg-[#FEF2F2]"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>

            <button
              type="submit"
              disabled={saving || !name.trim()}
              className="min-h-[44px] rounded-xl bg-[#0D7A6F] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0A6158] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface FriendProfileModalProps {
  member: RoomMemberDoc;
  roomLabel: string;
  onClose: () => void;
  onStartAudioCall: () => void;
  onStartVideoCall: () => void;
}

export function FriendProfileModal({
  member,
  roomLabel,
  onClose,
  onStartAudioCall,
  onStartVideoCall,
}: FriendProfileModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-t-3xl border border-[#E4E7EC] bg-white p-6 shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#E4E7EC] sm:hidden" />
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#5B6472] transition-colors hover:bg-[#F1F3F6]"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col items-center text-center">
          <Avatar name={member.displayName} src={member.photoURL} size="xl" />
          <h2 className="mt-4 text-xl font-semibold text-[#111827]">
            {member.displayName}
          </h2>
          <p className="mt-1 text-xs text-[#5B6472]">
            {member.role === 'owner' ? 'Admin' : 'Member'} · {roomLabel}
          </p>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-3 py-3 text-xs font-medium text-[#111827] transition-colors hover:bg-[#F1F3F6]"
          >
            <MessageSquare className="h-5 w-5 text-[#0D7A6F]" />
            Message
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onStartAudioCall();
            }}
            className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-3 py-3 text-xs font-medium text-[#111827] transition-colors hover:bg-[#E8F4F2]"
          >
            <Phone className="h-5 w-5 text-[#0D7A6F]" />
            Audio
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onStartVideoCall();
            }}
            className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-3 py-3 text-xs font-medium text-[#111827] transition-colors hover:bg-[#E8F4F2]"
          >
            <Video className="h-5 w-5 text-[#0D7A6F]" />
            Video
          </button>
        </div>
      </div>
    </div>
  );
}
