import { Component, type ReactNode } from 'react';
import { actionButtonVariants } from '@/lib/buttonVariants';

interface State {
  failed: boolean;
}

/** Catches render errors and lazy-chunk load failures so a screen never goes blank. */
export default class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = { failed: false };

  // Navigating to another route clears the error, so one bad screen never traps the whole app.
  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto flex min-h-[60vh] max-w-md flex-col items-start justify-center gap-4 px-4">
        <p className="kicker">Something broke</p>
        <h1 className="font-display text-6xl uppercase leading-[0.9]">
          Total <span className="text-brick text-glow-brick">brick.</span>
        </h1>
        <p className="text-[15px] text-muted-foreground">This screen failed to load. Check your connection and try again.</p>
        <button type="button" onClick={() => window.location.reload()} className={actionButtonVariants({ tone: 'hit', size: 'lg' })}>
          Reload
        </button>
        <a href="/" className={actionButtonVariants({ tone: 'primary', size: 'lg' })}>
          Back to Live
        </a>
      </div>
    );
  }
}
