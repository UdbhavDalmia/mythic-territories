// SECTION: IMPORTS
import React from 'react';
import { AlertTriangle, RotateCcw, Home } from 'lucide-react';

// SECTION: COMPONENT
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
          <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
            <div
              className="absolute -inset-[25%]"
              style={{
                background:
                  'radial-gradient(circle at 25% 48%, rgba(56,189,248,0.14) 0%, transparent 58%), radial-gradient(circle at 75% 48%, rgba(249,115,22,0.14) 0%, transparent 58%)'
              }}
            />
          </div>
          <div className="relative z-10 max-w-md w-full text-center flex flex-col items-center">
            <AlertTriangle
              className="mb-4 h-12 w-12 text-ember-gold drop-shadow-[0_0_20px_rgba(245,158,11,0.45)]"
              aria-hidden="true"
            />
            <p className="font-label-caps text-[10px] tracking-[0.34em] text-ember-gold/80 uppercase">
              Unexpected Error
            </p>
            <h2 className="almendra-font mt-1.5 text-3xl sm:text-4xl font-bold tracking-[0.12em] text-pure-snow uppercase">
              Something Went Wrong
            </h2>
            <p className="mt-2.5 text-sm text-on-surface-variant/85 leading-relaxed max-w-sm">
              The battlefield hit an unexpected snag. Try reloading this view or head back to the lobby.
            </p>

            {this.state.error?.message && (
              <details className="mt-5 w-full border-t border-b border-outline/20 py-2.5 text-left">
                <summary className="cursor-pointer font-label-caps text-[10px] tracking-[0.22em] uppercase text-on-surface-variant hover:text-pure-snow transition-colors">
                  Technical details
                </summary>
                <p className="mt-2 font-mono text-xs text-slate-300/90 break-words">
                  {this.state.error.message}
                </p>
              </details>
            )}

            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={this.handleRetry}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ember-gold hover:bg-amber-400 px-7 py-2.5 font-label-caps text-xs font-bold tracking-[0.22em] text-void-black uppercase shadow-[0_0_24px_rgba(245,158,11,0.35)] transition-all hover:scale-[1.03] active:scale-[0.98] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Try Again</span>
              </button>
              {this.props.onReset && (
                <button
                  type="button"
                  onClick={this.handleReturnMenu}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-white/[0.05] hover:bg-white/[0.1] px-7 py-2.5 font-label-caps text-xs font-bold tracking-[0.22em] text-pure-snow/90 uppercase transition-colors cursor-pointer"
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