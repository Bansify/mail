import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ui_error_boundary', error?.message, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        role="alert"
        className="flex flex-col items-center justify-center p-6 text-center min-h-[240px] bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface gap-3"
      >
        <p className="text-base font-bold">{this.props.fallbackTitle || 'Something went wrong'}</p>
        <p className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-md">
          {this.state.message}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="px-4 py-2 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-xs font-semibold cursor-pointer"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-full bg-card-mint text-on-card-mint text-xs font-semibold cursor-pointer"
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}
