import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F4F3EF] dark:bg-[#101D35] p-6">
          <div className="max-w-md w-full rounded-2xl border border-[#E4E6EA] dark:border-[#263F65] bg-white dark:bg-[#172A43] p-6 space-y-4 shadow-sm">
            <h2 className="text-lg font-bold font-display text-[#172033] dark:text-[#F5F8FB]">
              Something went wrong
            </h2>
            <p className="text-sm text-[#737C8B] dark:text-[#A8B9D2] break-words">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-xl bg-[#101D35] hover:bg-[#172A43] dark:bg-[#CFE5F7] dark:hover:bg-[#DDF1FA] text-white dark:text-[#101D35] text-sm font-semibold transition-colors cursor-pointer"
            >
              Reload CONNECT
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
