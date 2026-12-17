import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected error occurred.',
    };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#eff5fc] flex items-center justify-center p-5">
          <div className="max-w-sm w-full bg-white rounded-2xl p-5 shadow-md border border-black/10 text-center space-y-3">
            <h2 className="text-[17px] font-semibold text-[#1c1e21]">Something went wrong</h2>
            <p className="text-[13px] text-[#65676b] break-words">
              Please reload the page to restore your saved workspace.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full h-10 rounded-lg bg-[#1877f2] text-white text-[14px] font-medium"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
