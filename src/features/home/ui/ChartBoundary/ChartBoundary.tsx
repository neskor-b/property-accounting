import { Component, type ReactNode } from 'react';
/** Contains chart-only rendering failures; changing the attempt key mounts a fresh boundary. */
export class ChartBoundary extends Component<
  { readonly children: ReactNode; readonly fallback: ReactNode },
  { readonly failed: boolean }
> {
  public state = { failed: false };
  public static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true };
  }
  public render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
