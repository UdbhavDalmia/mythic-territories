import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Uncaught UI error:', error, errorInfo);
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReturnMenu = () => {
    this.setState({ hasError: false, error: null });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full min-h-[300px] flex items-center justify-center p-6 bg-slate-950/90 text-slate-100">
          <div className="max-w-md w-full rounded-xl border border-slate-700/80 bg-slate-900/95 p-6 shadow-2xl text-center space-y-4">
            <h2 className="text-lg font-semibold text-sky-300">Something went wrong</h2>
            <p className="text-sm text-slate-300 break-words">
              {this.state.error?.message || 'An unexpected rendering error occurred.'}
            </p>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={this.handleRetry}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-medium transition-colors"
              >
                Try Again
              </button>
              {this.props.onReset && (
                <button
                  type="button"
                  onClick={this.handleReturnMenu}
                  className="px-4 py-2 rounded-lg border border-slate-600 hover:bg-slate-800 text-slate-200 text-sm font-medium transition-colors"
                >
                  Main Menu
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
