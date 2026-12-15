import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps { panelName: string; children: React.ReactNode; }
interface ErrorBoundaryState { hasError: boolean; message: string; }

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }
  handleReset = () => this.setState({ hasError: false, message: '' });

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-3 border border-border bg-bg-surface p-4 text-center">
          <AlertTriangle className="h-6 w-6 text-danger" />
          <div className="text-sm font-medium text-text-primary">{this.props.panelName} crashed</div>
          <p className="max-w-xs text-xs text-text-muted">{this.state.message}</p>
          <button
            type="button"
            onClick={this.handleReset}
            className="inline-flex items-center gap-1.5 rounded-sm border border-border-strong bg-bg-elevated px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-hover"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reload Panel
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
