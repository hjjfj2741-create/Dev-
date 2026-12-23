import { useState } from 'react';
import { Users, X } from 'lucide-react';

interface GroupCreateModalProps {
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}

export function GroupCreateModal({ onClose, onCreate }: GroupCreateModalProps) {
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a group name.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onCreate(trimmed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create group.');
    } finally {
      setSubmitting(false);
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
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E8F4F2] text-[#0D7A6F]">
              <Users className="h-5 w-5" />
            </span>
            <h2 className="text-lg font-semibold text-[#111827]">Create Group Chat</h2>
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

        <p className="mt-2 text-sm text-[#5B6472]">
          Create a group and share the invite link to add up to 10 friends.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="group-name-input" className="block text-sm font-medium text-[#111827]">
              Group Name
            </label>
            <input
              id="group-name-input"
              type="text"
              autoFocus
              maxLength={60}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder="e.g., Weekend Crew, College Friends"
              className="mt-1.5 w-full rounded-xl border border-[#E4E7EC] bg-[#F8F9FB] px-4 py-3 text-sm text-[#111827] placeholder:text-[#788292] focus:border-[#0D7A6F] focus:bg-white focus:outline-none"
            />
          </div>

          {error && <p className="text-sm font-medium text-[#DC2626]">{error}</p>}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] rounded-xl px-4 py-2.5 text-sm font-medium text-[#5B6472] transition-colors hover:bg-[#F1F3F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="min-h-[44px] rounded-xl bg-[#0D7A6F] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0A6158] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Create Group'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
