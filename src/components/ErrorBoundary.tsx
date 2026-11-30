import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('INHIRE Command Centre ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string; path?: string };
        if (parsed.error) {
          friendly = `Permission or data error (${parsed.operationType || 'read'} on ${parsed.path || 'workspace'}): ${parsed.error}`;
        }
      } catch {
        // Non-JSON error message
      }

      return (
        <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#E5E8EE] rounded-lg p-8">
            <div className="flex items-center gap-3 text-[#14263D] mb-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <h2 className="text-lg font-semibold">Workspace Notice</h2>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed mb-6">{friendly}</p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#14263D] text-white text-sm font-medium rounded-md hover:bg-[#1e3757] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Command Centre
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
