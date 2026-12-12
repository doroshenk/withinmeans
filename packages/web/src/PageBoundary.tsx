import { Component, Suspense, type ReactNode } from 'react';

interface PageBoundaryProps {
  children: ReactNode;
  /** Reloads the site; a test passes its own. */
  reload?: () => void;
}

/**
 * H-15: where a page loaded on first open (React.lazy) is shown. While its code arrives it shows
 * Loading; if the download fails (offline, a flaky connection) it says so and offers a reload,
 * instead of the whole app going blank. A reload is needed: React.lazy remembers the failure.
 */
export class PageBoundary extends Component<PageBoundaryProps, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render() {
    if (this.state.failed) {
      const reload = this.props.reload ?? (() => window.location.reload());
      return (
        <div role="alert">
          <p>This page didn&apos;t load. Check your connection, then reload.</p>
          <button type="button" className="button" onClick={reload}>
            Reload
          </button>
        </div>
      );
    }
    return <Suspense fallback={<p role="status">Loading…</p>}>{this.props.children}</Suspense>;
  }
}
