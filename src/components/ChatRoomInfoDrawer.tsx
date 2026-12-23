import { useState } from 'react';
import {
  Check,
  Copy,
  Pencil,
  Play,
  UserPlus,
  Users,
  X,
  Youtube,
} from 'lucide-react';
import { Avatar } from './Avatar';
import { getInviteShareUrl } from '../lib/format';
import { getYouTubeThumbnailUrl } from '../lib/youtube';
import type {
  ActiveVideoItem,
  MessageDoc,
  RoomDoc,
  RoomMemberDoc,
} from '../types/chat';

interface ChatRoomInfoDrawerProps {
  room: RoomDoc;
  currentUid: string;
  members: RoomMemberDoc[];
  messages: MessageDoc[];
  personalInviteCode: string;
  onClose: () => void;
  onPlayVideo: (video: ActiveVideoItem) => void;
  onOpenInvite: (tab: 'share' | 'group' | 'join') => void;
  onSelectMember: (member: RoomMemberDoc) => void;
  onRenameGroup: (newName: string) => Promise<void>;
  onNotify: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

export function ChatRoomInfoDrawer({
  room,
  currentUid,
  members,
  messages,
  personalInviteCode,
  onClose,
  onPlayVideo,
  onOpenInvite,
  onSelectMember,
  onRenameGroup,
  onNotify,
}: ChatRoomInfoDrawerProps) {
  const [activeTab, setActiveTab] = useState<'videos' | 'members'>('videos');
  const [copied, setCopied] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(room.name);
  const [savingName, setSavingName] = useState(false);

  const sharedVideos = messages
    .filter((m) => m.type === 'youtube' && m.youtubeId)
    .slice()
    .reverse();

  const shareCode = room.type === 'group' ? room.inviteCode : personalInviteCode;
  const shareUrl = getInviteShareUrl(
    shareCode,
    room.type === 'group' ? 'room' : 'direct',
  );

  const canRename = room.type === 'group' && room.creatorId === currentUid;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onNotify('Invite link copied to clipboard.', 'success');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Could not copy invite link.', 'error');
    }
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameDraft.trim();
    if (!trimmed || trimmed === room.name) {
      setEditingName(false);
      return;
    }
    setSavingName(true);
    try {
      await onRenameGroup(trimmed);
      setEditingName(false);
    } finally {
      setSavingName(false);
    }
  };

  return (
    <aside className="flex h-full w-full flex-col border-l border-[#E4E7EC] bg-white lg:w-[320px] lg:shrink-0">
      <div className="flex items-center justify-between border-b border-[#E4E7EC] px-4 py-3.5">
        <h3 className="text-sm font-semibold text-[#111827]">Chat Details</h3>
        <button
          type="button"
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-full text-[#5B6472] transition-colors hover:bg-[#F1F3F6]"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Group name edit bar for group creator */}
      {room.type === 'group' && (
        <div className="border-b border-[#E4E7EC] px-4 py-3">
          {editingName ? (
            <form onSubmit={handleSaveName} className="flex items-center gap-2">
              <input
                type="text"
                autoFocus
                maxLength={60}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-[#0D7A6F] bg-white px-3 py-1.5 text-sm text-[#111827] focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingName}
                className="rounded-lg bg-[#0D7A6F] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0A6158]"
              >
                Save
              </button>
            </form>
          ) : (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#111827]">
                  {room.name}
                </p>
                <p className="text-xs text-[#5B6472]">
                  {members.length} / 10 members
                </p>
              </div>
              {canRename && (
                <button
                  type="button"
                  onClick={() => {
                    setNameDraft(room.name);
                    setEditingName(true);
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#5B6472] hover:bg-[#F1F3F6] hover:text-[#111827]"
                  title="Rename group"
                  aria-label="Rename group"
                >
                  <Pencil className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="border-b border-[#E4E7EC] p-3">
        <div className="flex items-center gap-1 rounded-xl bg-[#F1F3F6] p-1">
          <button
            type="button"
            onClick={() => setActiveTab('videos')}
            className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
              activeTab === 'videos'
                ? 'bg-white text-[#111827] shadow-sm'
                : 'text-[#5B6472] hover:text-[#111827]'
            }`}
          >
            <Youtube className="h-3.5 w-3.5 text-[#DC2626]" />
            Videos ({sharedVideos.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('members')}
            className={`inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
              activeTab === 'members'
                ? 'bg-white text-[#111827] shadow-sm'
                : 'text-[#5B6472] hover:text-[#111827]'
            }`}
          >
            <Users className="h-3.5 w-3.5 text-[#0D7A6F]" />
            Members ({members.length})
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="chat-scroll flex-1 overflow-y-auto p-4">
        {activeTab === 'videos' ? (
          sharedVideos.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Youtube className="h-9 w-9 text-[#D1D5DB]" />
              <p className="mt-3 text-sm font-medium text-[#111827]">
                No shared videos yet
              </p>
              <p className="mt-1 max-w-[210px] text-xs leading-relaxed text-[#5B6472]">
                Paste any YouTube link into the chat and it will appear here for easy replay.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {sharedVideos.map((msg) => (
                <VideoLibraryItem
                  key={msg.id}
                  message={msg}
                  onPlay={() =>
                    onPlayVideo({
                      videoId: msg.youtubeId,
                      title: msg.youtubeTitle || 'YouTube Video',
                      url: msg.youtubeUrl,
                      senderName: msg.senderName,
                    })
                  }
                />
              ))}
            </div>
          )
        ) : (
          <div className="space-y-5">
            <div className="rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] p-3.5">
              <p className="text-xs font-medium text-[#111827]">
                {room.type === 'group' ? 'Invite friends to this group' : 'Invite a new friend'}
              </p>
              <p className="mt-1 font-mono text-sm font-semibold tracking-wider text-[#0A6158] tabular-nums">
                {shareCode}
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0D7A6F] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#0A6158]"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy Link'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenInvite(room.type === 'group' ? 'group' : 'share')}
                  className="inline-flex min-h-[38px] items-center justify-center rounded-lg border border-[#E4E7EC] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] hover:bg-[#F1F3F6]"
                  aria-label="More invite options"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-[#5B6472]">Participants</p>
              <ul className="divide-y divide-[#F1F3F6]">
                {members.map((member) => (
                  <li key={member.uid}>
                    <button
                      type="button"
                      onClick={() => onSelectMember(member)}
                      className="flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left transition-colors hover:bg-[#F8F9FB]"
                    >
                      <Avatar
                        name={member.displayName}
                        src={member.photoURL}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[#111827]">
                          {member.displayName}
                          {member.uid === currentUid ? ' (You)' : ''}
                        </p>
                        <p className="text-xs text-[#5B6472]">
                          {member.role === 'owner' ? 'Admin' : 'Member'}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

function VideoLibraryItem({
  message,
  onPlay,
}: {
  message: MessageDoc;
  onPlay: () => void;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <button
      type="button"
      onClick={onPlay}
      className="group flex w-full gap-3 rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] p-2 text-left transition-colors hover:border-[#0D7A6F]/35 hover:bg-white"
    >
      <div className="relative aspect-video w-24 shrink-0 overflow-hidden rounded-lg bg-[#181C22]">
        {!failed ? (
          <img
            src={getYouTubeThumbnailUrl(message.youtubeId)}
            alt={message.youtubeTitle || 'YouTube'}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[#1E242E]">
            <Youtube className="h-5 w-5 text-[#DC2626]" />
          </div>
        )}
        <div className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover:bg-black/40">
          <Play className="h-4 w-4 fill-white text-white" />
        </div>
      </div>

      <div className="min-w-0 flex-1 py-0.5">
        <p className="line-clamp-2 text-xs font-semibold text-[#111827]">
          {message.youtubeTitle || 'YouTube Video'}
        </p>
        <p className="mt-1 truncate text-[11px] text-[#5B6472]">
          {message.senderName}
        </p>
      </div>
    </button>
  );
}
