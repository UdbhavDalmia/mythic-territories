import React from 'react';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';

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
        <div className="relative w-full h-full min-h-screen flex items-center justify-center p-6 bg-void-black text-slate-100 overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_50%,rgba(56,189,248,0.12),transparent_55%),radial-gradient(circle_at_85%_50%,rgba(249,115,22,0.12),transparent_55%)]" />
          <div className="relative z-10 max-w-md w-full rounded-2xl border border-ember-gold/30 bg-slate-900/85 backdrop-blur-xl p-8 shadow-[0_24px_80px_rgba(0,0,0,0.65)] text-center space-y-5">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-ember-gold/40 bg-ember-gold/10 text-ember-gold">
              <AlertTriangle className="h-6 w-6" aria-hidden="true" />
            </div>

            <div className="space-y-1.5">
              <h2 className="almendra-font text-2xl sm:text-3xl font-bold tracking-wide text-ember-gold">
                Something Went Wrong
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                The battlefield hit an unexpected snag. Try reloading this view or head back to the lobby.
              </p>
            </div>

            {this.state.error?.message && (
              <details className="rounded-lg border border-slate-700/60 bg-slate-950/60 px-3 py-2 text-left">
                <summary className="cursor-pointer text-[11px] font-medium uppercase tracking-wider text-slate-400 hover:text-slate-200">
                  Technical details
                </summary>
                <p className="mt-1.5 font-mono text-xs text-slate-300 break-words">
                  {this.state.error.message}
                </p>
              </details>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-ember-gold hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Try Again</span>
              </button>
              {this.props.onReset && (
                <button
                  type="button"
                  onClick={this.handleReturnMenu}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-600/80 bg-slate-800/60 hover:bg-slate-700/70 text-slate-200 text-sm font-medium transition-colors cursor-pointer"
                >
                  <Home className="h-4 w-4" aria-hidden="true" />
                  <span>Main Menu</span>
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
