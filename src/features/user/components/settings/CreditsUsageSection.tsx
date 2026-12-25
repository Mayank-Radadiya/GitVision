"use client";

/**
 * Credits & Usage.
 *
 * Balance comes from `projectRouter.getCredits` and the ledger from
 * `userRouter.getCreditHistory`, paged through the server's own `nextOffset` so
 * the walk needs no client-side cursor maths.
 *
 * Paging is a plain offset state rather than `useInfiniteQuery`: tRPC v11 only
 * types the infinite hooks when the client is built with
 * `TRPCInfiniteQueryLink`, and `app-provider.tsx` uses a bare `httpBatchLink`.
 * One `useQuery` against a mutable `offset` reaches the same server contract
 * without re-wiring the provider every other client in the app shares.
 *
 * Loading and failed reads are distinct from a real zero or an empty ledger.
 */

import { useState } from "react";

import { trpc } from "@/src/lib/trpc/client";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Skeleton } from "@/shared/components/ui/skeleton";
import type { CreditReason } from "@/db/schema";

const PAGE_SIZE = 10;

const REASON_LABELS: Record<CreditReason, string> = {
  signup_grant: "Welcome credits",
  project_creation: "Project creation",
  commit_summary: "Commit summary",
  chat_turn: "Chat message",
  risk_analysis: "Risk analysis",
  claim: "Credit claim",
  daily_grant: "Daily credits",
};

function reasonLabel(reason: CreditReason, delta: number): string {
  const label = REASON_LABELS[reason] ?? "Credit adjustment";
  return delta > 0 &&
    [
      "project_creation",
      "commit_summary",
      "chat_turn",
      "risk_analysis",
    ].includes(reason)
    ? `${label} refund`
    : label;
}

const dateFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

export default function CreditsUsageSection() {
  const [offset, setOffset] = useState(0);

  const balance = trpc.project.getCredits.useQuery(undefined, {
    staleTime: 60_000,
  });
  const retryBalance = () => void balance.refetch();
  const history = trpc.user.getCreditHistory.useQuery(
    { limit: PAGE_SIZE, offset },
    { placeholderData: (previous) => previous },
  );

  const entries = history.data?.items ?? [];
  const nextOffset = history.data?.nextOffset ?? null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Credits &amp; Usage</CardTitle>
        <CardDescription>
          Every grant and spend on your account, newest first.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {balance.isError ? (
          <div role="alert" className="space-y-2 text-sm">
            <p>Unable to load your credit balance.</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void balance.refetch()}
              disabled={balance.isFetching}
            >
              Retry balance
            </Button>
          </div>
        ) : balance.isPending ? (
          <Skeleton aria-label="Loading credit balance" className="h-9 w-40" />
        ) : typeof balance.data !== "number" ? (
          <div role="alert" className="space-y-2 text-sm">
            <p>Your credit balance is unavailable.</p>
            <Button variant="outline" size="sm" onClick={retryBalance}>
              Retry balance
            </Button>
          </div>
        ) : (
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-semibold tabular-nums">
              {balance.data}
            </span>
            <span className="text-muted-foreground text-sm">
              credits available
            </span>
          </div>
        )}

        {history.isError ? (
          <div role="alert" className="space-y-2 text-sm">
            <p>Unable to load your credit activity.</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void history.refetch()}
              disabled={history.isFetching}
            >
              Retry activity
            </Button>
          </div>
        ) : history.isPending || !history.data ? (
          <Skeleton
            aria-label="Loading credit activity"
            className="h-24 w-full"
          />
        ) : entries.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No credit activity yet.
          </p>
        ) : (
          <ul className="divide-border divide-y text-sm">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="flex items-center justify-between gap-4 py-2"
              >
                <div className="flex flex-col">
                  <Badge variant="secondary" className="w-fit">
                    {reasonLabel(entry.reason, entry.delta)}
                  </Badge>
                  <span className="text-muted-foreground mt-1 text-xs">
                    {dateFormat.format(new Date(entry.createdAt))}
                  </span>
                </div>
                <div className="text-right">
                  <span
                    className={
                      entry.delta >= 0
                        ? "font-medium tabular-nums"
                        : "text-destructive font-medium tabular-nums"
                    }
                  >
                    {entry.delta >= 0 ? "+" : ""}
                    {entry.delta}
                  </span>
                  <span className="text-muted-foreground block text-xs">
                    balance {entry.balanceAfter}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}

        {history.isFetching && !history.isPending && (
          <p role="status" className="text-muted-foreground text-sm">
            Updating credit activity…
          </p>
        )}
        {!history.isError && (nextOffset !== null || offset > 0) && (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
              disabled={offset === 0 || history.isFetching}
            >
              Newer
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => nextOffset !== null && setOffset(nextOffset)}
              disabled={nextOffset === null || history.isFetching}
            >
              Older
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
