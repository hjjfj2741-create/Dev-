import { useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  MessageCircle,
  Share2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { getInviteShareUrl } from '../lib/format';
import type { RoomDoc, UserProfile } from '../types/chat';

interface InviteModalProps {
  profile: UserProfile;
  activeRoom: RoomDoc | null;
  initialTab?: 'share' | 'group' | 'join';
  onClose: () => void;
  onAcceptCode: (code: string) => Promise<void>;
  onNotify: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

export function InviteModal({
  profile,
  activeRoom,
  initialTab = 'share',
  onClose,
  onAcceptCode,
  onNotify,
}: InviteModalProps) {
  const isGroup = activeRoom?.type === 'group';
  const [tab, setTab] = useState<'share' | 'group' | 'join'>(
    initialTab === 'group' && !isGroup ? 'share' : initialTab,
  );
  const [friendCode, setFriendCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const personalUrl = getInviteShareUrl(profile.inviteCode, 'direct');
  const groupUrl = isGroup && activeRoom ? getInviteShareUrl(activeRoom.inviteCode, 'room') : '';

  const currentCode =
    tab === 'group' && isGroup && activeRoom ? activeRoom.inviteCode : profile.inviteCode;
  const currentUrl = tab === 'group' && isGroup ? groupUrl : personalUrl;
  const shareMessage =
    tab === 'group' && isGroup && activeRoom
      ? `Join my "${activeRoom.name}" group on Chat Me for messages, voice notes, video calls, and YouTube sharing! Code: ${currentCode}\n${currentUrl}`
      : `Connect with me on Chat Me! Send messages, voice notes, video calls, and YouTube links. My invite code: ${currentCode}\n${currentUrl}`;

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;

  const handleCopy = async (value: string, key: string, successText: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onNotify(successText, 'success');
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      onNotify('Could not copy. Please select and copy manually.', 'error');
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Chat Me Invite',
          text: shareMessage,
          url: currentUrl,
        });
      } catch {
        // User cancelled share sheet
      }
    } else {
      void handleCopy(shareMessage, 'native', 'Invite message copied to clipboard.');
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = friendCode.trim();
    if (!cleaned) {
      setJoinError("Please enter a friend's invite code or link.");
      return;
    }

    let extracted = cleaned;
    try {
      if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
        const parsed = new URL(cleaned);
        extracted =
          parsed.searchParams.get('invite') ||
          parsed.searchParams.get('join') ||
          cleaned;
      }
    } catch {
      // Treat as raw code
    }

    setJoining(true);
    setJoinError('');
    try {
      await onAcceptCode(extracted);
      onClose();
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Unable to connect.');
    } finally {
      setJoining(false);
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
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E8F4F2] text-[#0D7A6F]">
              <UserPlus className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-semibold text-[#111827]">Invite Friends</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#5B6472] transition-colors hover:bg-[#F1F3F6]"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 flex items-center gap-1 rounded-xl bg-[#F1F3F6] p-1">
          <button
            type="button"
            onClick={() => setTab('share')}
            className={`min-h-[38px] flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
              tab === 'share'
                ? 'bg-white text-[#111827] shadow-sm'
                : 'text-[#5B6472] hover:text-[#111827]'
            }`}
          >
            My Link
          </button>
          {isGroup && activeRoom && (
            <button
              type="button"
              onClick={() => setTab('group')}
              className={`inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                tab === 'group'
                  ? 'bg-white text-[#111827] shadow-sm'
                  : 'text-[#5B6472] hover:text-[#111827]'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Group Link
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('join')}
            className={`min-h-[38px] flex-1 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
              tab === 'join'
                ? 'bg-white text-[#111827] shadow-sm'
                : 'text-[#5B6472] hover:text-[#111827]'
            }`}
          >
            Join by Code
          </button>
        </div>

        {tab !== 'join' ? (
          <div className="mt-5 space-y-4">
            <p className="text-sm leading-relaxed text-[#5B6472]">
              {tab === 'group' && activeRoom
                ? `Share this invite link so friends can join "${activeRoom.name}" directly.`
                : 'Send this link or code to a friend. As soon as they sign in, your chat opens automatically.'}
            </p>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-4 py-3">
              <div>
                <p className="text-xs text-[#5B6472]">
                  {tab === 'group' ? 'Group Invite Code' : 'Personal Invite Code'}
                </p>
                <p className="mt-0.5 font-mono text-xl font-semibold tracking-widest text-[#111827] tabular-nums">
                  {currentCode}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(currentCode, 'code', 'Invite code copied.')}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E4E7EC] bg-white px-3.5 py-2 text-xs font-medium text-[#111827] transition-colors hover:bg-[#F1F3F6]"
              >
                {copiedKey === 'code' ? (
                  <Check className="h-4 w-4 text-[#0D7A6F]" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                {copiedKey === 'code' ? 'Copied' : 'Copy Code'}
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[#E4E7EC] bg-white p-2 pl-3.5">
              <Link2 className="h-4 w-4 shrink-0 text-[#788292]" />
              <input
                type="text"
                readOnly
                value={currentUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="min-w-0 flex-1 bg-transparent text-xs text-[#111827] focus:outline-none sm:text-sm"
                aria-label="Invite link"
              />
              <button
                type="button"
                onClick={() =>
                  handleCopy(currentUrl, 'url', 'Invite link copied to clipboard.')
                }
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0D7A6F] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#0A6158]"
              >
                {copiedKey === 'url' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === 'url' ? 'Copied' : 'Copy Link'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-4 py-2.5 text-sm font-medium text-[#111827] transition-colors hover:border-[#0D7A6F]/30 hover:bg-[#E8F4F2] hover:text-[#0A6158]"
              >
                <MessageCircle className="h-4 w-4 text-[#0D7A6F]" />
                WhatsApp
              </a>
              <button
                type="button"
                onClick={handleNativeShare}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-4 py-2.5 text-sm font-medium text-[#111827] transition-colors hover:bg-[#F1F3F6]"
              >
                <Share2 className="h-4 w-4 text-[#5B6472]" />
                Share
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleJoinSubmit} className="mt-5 space-y-4">
            <p className="text-sm leading-relaxed text-[#5B6472]">
              Paste your friend&apos;s 8-character invite code or full invite link below to connect right away.
            </p>
            <div>
              <label htmlFor="friend-invite-code" className="block text-sm font-medium text-[#111827]">
                Invite Code or Link
              </label>
              <input
                id="friend-invite-code"
                type="text"
                autoFocus
                value={friendCode}
                onChange={(e) => {
                  setFriendCode(e.target.value);
                  setJoinError('');
                }}
                placeholder="e.g., K7M4P9X2 or invite URL"
                className="mt-1.5 w-full rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-4 py-3 font-mono text-sm tracking-wide text-[#111827] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#788292] focus:border-[#0D7A6F] focus:bg-white focus:outline-none"
              />
            </div>

            {joinError && <p className="text-sm font-medium text-[#DC2626]">{joinError}</p>}

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-medium text-[#5B6472] hover:bg-[#F1F3F6]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={joining || !friendCode.trim()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0D7A6F] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0A6158] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <UserPlus className="h-4 w-4" />
                {joining ? 'Connecting...' : 'Connect'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
