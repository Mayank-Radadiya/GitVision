"use client";

import { Component, Suspense, use, type ReactNode } from "react";
import type { Widget } from "@/features/projects/hooks/use-overview";
import { Skeleton } from "@/shared/components/ui/skeleton";

function Failure({
  label,
  retry,
  busy,
}: {
  label: string;
  retry: () => void;
  busy: boolean;
}) {
  return (
    <div className="overview-failure" role="alert">
      <span>Couldn’t load {label}.</span>
      <button type="button" disabled={busy} onClick={retry}>
        {busy ? "Retrying…" : "Retry"}
      </button>
    </div>
  );
}
class PanelBoundary extends Component<
  { compact?: boolean; label: string; retry: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed && this.props.compact)
      return <span>Unavailable</span>;
    return this.state.failed ? (
      <Failure
        label={this.props.label}
        busy={false}
        retry={() => {
          this.props.retry();
          this.setState({ failed: false });
        }}
      />
    ) : (
      this.props.children
    );
  }
}
interface Props<T> {
  source: Widget<T>;
  label: string;
  children: (data: T) => ReactNode;
  fallback?: ReactNode;
  compact?: boolean;
}
function Content<T>({ source, label, children, fallback, compact }: Props<T>) {
  const streamed = source.stream ? use(source.stream) : undefined;
  const data = source.data ?? (streamed?.ok ? streamed.data : undefined);
  const failed = source.failed || streamed?.ok === false;
  if (failed && !data)
    return compact ? (
      <span className="text-muted-foreground text-xs">Unavailable</span>
    ) : (
      <Failure label={label} busy={source.fetching} retry={source.retry} />
    );
  if (!data) return fallback;
  return (
    <>
      {failed && !compact && (
        <div role="alert" className="overview-failure">
          Showing the last available {label}.{" "}
          <button disabled={source.fetching} onClick={source.retry}>
            Retry
          </button>
        </div>
      )}
      {children(data)}
    </>
  );
}

export function Panel<T>(props: Props<T>) {
  const fallback =
    props.fallback !== undefined ? (
      props.fallback
    ) : props.compact ? (
      <span className="bg-muted h-7 w-16 rounded-md motion-safe:animate-pulse" />
    ) : (
      <Skeleton className="h-7 w-16" />
    );
  return (
    <PanelBoundary
      compact={props.compact}
      label={props.label}
      retry={props.source.retry}
    >
      <Suspense fallback={fallback}>
        <Content {...props} fallback={fallback} />
      </Suspense>
    </PanelBoundary>
  );
}
