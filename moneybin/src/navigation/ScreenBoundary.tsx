import React from 'react';
import { Screen, ErrorState } from '../components';

/** If one screen crashes, show a calm "try again" page (with back) instead of a blank white screen. */
export class ScreenBoundary extends React.Component<
  { children: React.ReactNode; resetKey?: string },
  { failed: boolean; msg: string }
> {
  state = { failed: false, msg: '' };
  static getDerivedStateFromError(e: unknown) {
    return {
      failed: true,
      msg: String((e as Error)?.message ?? e).slice(0, 140),
    };
  }
  componentDidUpdate(prev: { resetKey?: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) {
      this.setState({ failed: false, msg: '' });
    }
  }
  render() {
    if (this.state.failed) {
      return (
        <Screen back>
          <ErrorState
            error={new Error(`This page could not open. ${this.state.msg}`)}
            onRetry={() => this.setState({ failed: false, msg: '' })}
          />
        </Screen>
      );
    }
    return this.props.children;
  }
}
