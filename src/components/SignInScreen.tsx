import { useState } from 'react';
import { MessageSquare, Mic, PhoneCall, UserPlus, Youtube } from 'lucide-react';

interface SignInScreenProps {
  pendingInviteCode: string | null;
  pendingInviteKind: 'direct' | 'room' | null;
  onSignIn: () => Promise<void>;
}

export function SignInScreen({
  pendingInviteCode,
  pendingInviteKind,
  onSignIn,
}: SignInScreenProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [heroFailed, setHeroFailed] = useState(false);

  const handleClick = async () => {
    setLoading(true);
    setError('');
    try {
      await onSignIn();
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      if (message.includes('popup-closed-by-user')) {
        setError('Sign-in window was closed. Please try again.');
      } else {
        setError('Could not complete Google sign-in. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#F5F6F8]">
      {/* Minimal single-row top bar */}
      <header className="flex items-center justify-between gap-8 border-b border-[#E4E7EC] bg-white px-6 py-4 lg:px-12">
        <span className="shrink-0 whitespace-nowrap text-lg font-bold tracking-tight text-[#111827]">
          Chat Me
        </span>
        <nav className="hidden items-center gap-7 text-sm font-medium text-[#5B6472] md:flex">
          <a href="#features" className="whitespace-nowrap hover:text-[#111827]">
            Messaging
          </a>
          <a href="#features" className="whitespace-nowrap hover:text-[#111827]">
            Voice Notes
          </a>
          <a href="#features" className="whitespace-nowrap hover:text-[#111827]">
            Video Calls
          </a>
          <a href="#features" className="whitespace-nowrap hover:text-[#111827]">
            Groups
          </a>
        </nav>
        <button
          type="button"
          onClick={handleClick}
          disabled={loading}
          className="min-h-[40px] shrink-0 whitespace-nowrap rounded-xl bg-[#0D7A6F] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#0A6158] disabled:opacity-60"
        >
          {loading ? 'Opening...' : 'Sign In'}
        </button>
      </header>

      {/* Main split hero */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 items-center px-6 py-10 lg:px-12 lg:py-14">
        <div className="grid w-full grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col justify-center lg:col-span-6">
            {pendingInviteCode && (
              <div className="mb-6 rounded-xl border border-[#0D7A6F]/25 bg-[#E8F4F2] px-4 py-3 text-sm text-[#0A6158]">
                <p className="font-semibold">
                  {pendingInviteKind === 'room'
                    ? "You've been invited to join a group chat"
                    : 'A friend invited you to connect on Chat Me'}
                </p>
                <p className="mt-0.5 text-xs text-[#0A6158]/80">
                  Invite code:{' '}
                  <span className="font-mono font-semibold tabular-nums">
                    {pendingInviteCode}
                  </span>{' '}
                  — sign in to join instantly.
                </p>
              </div>
            )}

            <h1 className="max-w-xl text-balance text-4xl font-bold leading-[1.12] tracking-tight text-[#111827] sm:text-5xl">
              Message, call, and share moments in real time
            </h1>

            <p className="mt-5 max-w-lg text-base leading-relaxed text-[#5B6472] sm:text-lg">
              A clean, modern space for direct and group chats, instant voice notes, full-screen audio and video calls, and inline YouTube video sharing.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handleClick}
                disabled={loading}
                className="inline-flex min-h-[50px] items-center justify-center gap-3 rounded-xl bg-[#0D7A6F] px-7 py-3 text-base font-semibold text-white transition-colors hover:bg-[#0A6158] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.38-1.02 2.55-2.18 3.33v2.77h3.52c2.06-1.9 3.25-4.7 3.25-8.02 0-.65-.06-1.27-.17-1.81h.25z"
                    opacity="0.95"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 21.5c2.95 0 5.42-.97 7.23-2.64l-3.52-2.77c-.98.66-2.24 1.05-3.71 1.05-2.85 0-5.26-1.92-6.12-4.5H2.41v2.84C4.21 19.05 7.9 21.5 12.17 21.5z"
                    opacity="0.88"
                  />
                  <path
                    fill="currentColor"
                    d="M6.05 12.64c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V5.62H2.41C1.67 7.09 1.25 8.76 1.25 10.55s.42 3.46 1.16 4.93l3.64-2.84z"
                    opacity="0.8"
                  />
                  <path
                    fill="currentColor"
                    d="M12.17 3.96c1.6 0 3.04.55 4.17 1.63l3.13-3.13C17.58.71 15.11-.25 12.17-.25 7.9-.25 4.21 2.2 2.41 5.77l3.64 2.84c.86-2.58 3.27-4.65 6.12-4.65z"
                    opacity="0.9"
                  />
                </svg>
                {loading ? 'Signing in...' : 'Continue with Google'}
              </button>
            </div>

            {error && (
              <p className="mt-3 text-sm font-medium text-[#DC2626]">{error}</p>
            )}

            <div
              id="features"
              className="mt-10 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-[#E4E7EC] pt-7"
            >
              <div className="flex items-start gap-3">
                <MessageSquare className="mt-0.5 h-5 w-5 shrink-0 text-[#0D7A6F]" />
                <div>
                  <p className="text-sm font-semibold text-[#111827]">Direct & Group Chat</p>
                  <p className="mt-0.5 text-xs text-[#5B6472]">Real-time sync across devices</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Mic className="mt-0.5 h-5 w-5 shrink-0 text-[#0D7A6F]" />
                <div>
                  <p className="text-sm font-semibold text-[#111827]">Voice Messages</p>
                  <p className="mt-0.5 text-xs text-[#5B6472]">One-tap audio recording</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <PhoneCall className="mt-0.5 h-5 w-5 shrink-0 text-[#0D7A6F]" />
                <div>
                  <p className="text-sm font-semibold text-[#111827]">Audio & Video Calls</p>
                  <p className="mt-0.5 text-xs text-[#5B6472]">Full-screen live calling</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Youtube className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
                <div>
                  <p className="text-sm font-semibold text-[#111827]">YouTube Sharing</p>
                  <p className="mt-0.5 text-xs text-[#5B6472]">Play videos right inside chat</p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <UserPlus className="mt-0.5 h-5 w-5 shrink-0 text-[#0D7A6F]" />
                <div>
                  <p className="text-sm font-semibold text-[#111827]">Easy Friend Invites</p>
                  <p className="mt-0.5 text-xs text-[#5B6472]">Share a link or 8-digit code</p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[300px] overflow-hidden rounded-3xl border border-[#E4E7EC] bg-[#E8ECF0] lg:min-h-[480px]">
              {!heroFailed ? (
                <img
                  src="/src/assets/images/hero_baatcheet_connect_1798031570731.jpg"
                  alt="Friends laughing on a video call together"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#E8F4F2] to-[#DCE4EC] p-8 text-center">
                  <PhoneCall className="h-12 w-12 text-[#0D7A6F]" />
                  <p className="text-lg font-semibold text-[#111827]">
                    Chat Me — Stay connected effortlessly
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
