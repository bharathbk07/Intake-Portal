import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface DomainErrorBoundaryProps {
  domainName: string;
  children: React.ReactNode;
}

interface DomainErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Failure-isolation boundary for lazy-loaded frontend domain modules.
 * Prevents a runtime error in one domain (e.g., Intelligence or Admin)
 * from crashing the global application shell or public intake flow.
 */
export class DomainErrorBoundary extends React.Component<
  DomainErrorBoundaryProps,
  DomainErrorBoundaryState
> {
  constructor(props: DomainErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): DomainErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred while loading this workspace.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-6 text-sm text-[#991B1B] dark:border-[#991B1B]/70 dark:bg-[#450A0A]/50 dark:text-[#FCA5A5]"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C] dark:text-[#F87171]" aria-hidden="true" />
            <div className="min-w-0 flex-1 space-y-2">
              <h2 className="font-semibold text-[var(--v-text)]">
                Unable to load {this.props.domainName}
              </h2>
              <p className="text-xs leading-relaxed opacity-90">{this.state.message}</p>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--v-border-strong)] bg-[var(--v-surface)] px-3 py-1.5 text-xs font-medium text-[var(--v-text)] hover:bg-[var(--v-surface-muted)]"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry module
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
