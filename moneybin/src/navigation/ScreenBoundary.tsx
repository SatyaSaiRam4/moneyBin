import React from 'react';
import { Screen, ErrorState } from '../components';

/** If one screen crashes, show a calm "try again" page (with back) instead of a blank white screen. */
export class ScreenBoundary extends React.Component<
  { children: React.ReactNode; resetKey?: string },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false });
    }
  }
  render() {
    if (this.state.failed) {
      return (
        <Screen back>
          <ErrorState
            error={new Error('This page could not open.')}
            onRetry={() => this.setState({ failed: false })}
          />
        </Screen>
      );
    }
    return this.props.children;
  }
}
