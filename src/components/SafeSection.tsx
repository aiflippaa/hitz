import { Component, Fragment, type ReactNode } from 'react';
import { actionButtonVariants } from '@/lib/buttonVariants';

interface Props {
  /** What failed to load, e.g. "stats". Shown as "Couldn't load stats". */
  label: string;
  children: ReactNode;
  /** Runs before the section re-renders, e.g. to refetch its data. */
  onRetry?: () => void;
  /** Render nothing instead of the card (for small optional bits like a count). */
  silent?: boolean;
}

interface State {
  failed: boolean;
  attempt: number;
}

/** Keeps one broken section from taking the whole page down: shows a small card with Retry instead. */
export default class SafeSection extends Component<Props, State> {
  state: State = { failed: false, attempt: 0 };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(`[SafeSection:${this.props.label}]`, error);
  }

  private retry = () => {
    try {
      this.props.onRetry?.();
    } finally {
      this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }));
    }
  };

  render() {
    if (!this.state.failed) return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
    if (this.props.silent) return null;
    return (
      <div role="alert" className="hitz-card flex items-center justify-between gap-3 p-4">
        <p className="text-sm text-muted-foreground">Couldn&apos;t load {this.props.label}.</p>
        <button type="button" onClick={this.retry} className={actionButtonVariants({ tone: 'ghost', size: 'sm' })}>
          Retry
        </button>
      </div>
    );
  }
}
