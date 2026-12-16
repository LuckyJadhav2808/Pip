import { Component, type ErrorInfo, type ReactNode } from "react";
import { Pip } from "./Pip";
import { Button } from "./ui";
import { logError } from "@/lib/logger";

type Props = { children: ReactNode };
type State = { hasError: boolean };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    logError("react_error_boundary", "render_error");
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto flex min-h-dvh max-w-[560px] flex-col items-center justify-center gap-4 px-8 text-center">
          <Pip mood="sad" size={100} animate={false} />
          <h1 className="h1">Oops, Pip tripped</h1>
          <p className="text-ink2">Your notes are safe on this device. Let&apos;s reload the view.</p>
          <Button onClick={() => window.location.assign("/")}>Back to chat</Button>
        </div>
      );
    }
    return this.props.children;
  }
}
