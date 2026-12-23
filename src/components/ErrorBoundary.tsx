import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App ErrorBoundary caught:', error, info);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      let friendly = 'Something went wrong while loading your chats. Please reload the page.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error && String(parsed.error).includes('Quota exceeded')) {
          friendly = "Today's free database quota has been reached. Please try again tomorrow.";
        }
      } catch {
        // Non-JSON error message
      }

      return (
        <div className="flex min-h-dvh items-center justify-center bg-[#F5F6F8] p-6">
          <div className="w-full max-w-md rounded-2xl border border-[#E4E7EC] bg-white p-8 text-center">
            <h1 className="text-xl font-semibold text-[#111827]">
              Chat Me needs to reload
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#5B6472]">{friendly}</p>
            <button
              type="button"
              onClick={this.handleReload}
              className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0D7A6F] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#0A6158]"
            >
              <RefreshCw className="h-4 w-4" />
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
