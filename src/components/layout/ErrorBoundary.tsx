import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { AXChatLogo } from '../brand/AXChatLogo';
import { Button } from '../ui/Button';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected application error.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void error;
    void info;
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[var(--bg-canvas)] p-6 text-center">
          <div className="max-w-sm rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 shadow-lg space-y-4">
            <div className="flex justify-center"><AXChatLogo size="md" /></div>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--danger-soft)] text-[var(--danger)]">
              <TriangleAlert className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold">Something went wrong</h1>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{this.state.message}</p>
            </div>
            <Button className="w-full" onClick={() => window.location.reload()} icon={<RefreshCw className="h-4 w-4" />}>
              Reload AXChat
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
