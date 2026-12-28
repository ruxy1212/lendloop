"use client";

import { useMemo } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { LoanRow } from "@/components/loan-row";
import { AnimatePresence } from "motion/react";
import { CardSkeleton } from "@/components/card-skeleton";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

export default function IncomingRequestsPage() {
  const me = useQuery(api.users.me);
  const incoming = useQuery(api.loans.incoming, me ? {} : "skip");

  const { pendingLoans, activeAndPastLoans } = useMemo(() => {
    if (!incoming) return { pendingLoans: [], activeAndPastLoans: [] };
    const pending = incoming.filter((l) => l.status === "pending");
    const others = incoming.filter((l) => l.status !== "pending");
    return { pendingLoans: pending, activeAndPastLoans: others };
  }, [incoming]);

  return (
    <div className="space-y-8">
      {/* Header */}
      <PageHeader
        title="Incoming requests"
        description="Borrowing requests and active loans for your listed tools"
      />

      {incoming === undefined ? (
        <CardSkeleton
          isLoading
          count={3}
          cardHeight={96}
          className="space-y-3"
        >
          {null}
        </CardSkeleton>
      ) : incoming.length === 0 ? (
        <EmptyState
          title="No incoming requests yet"
          description="When neighbors request to borrow your tools, you can review and approve them here."
          action={
            <Button href="/app/listings" className="border border-transparent">
              Manage your listings →
            </Button>
          }
        />
      ) : (
        <div className="space-y-8">
          {/* Pending Action Needed */}
          {pendingLoans.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2">
                <h2 className="font-medium text-ink uppercase tracking-wider text-[11px]">
                  Pending Approval ({pendingLoans.length})
                </h2>
                <span className="size-2 rounded-full bg-ember" />
              </div>
              <ul className="space-y-3">
                <AnimatePresence mode="popLayout">
                  {pendingLoans.map((loan) => (
                    <LoanRow key={loan._id} loan={loan} role="owner" />
                  ))}
                </AnimatePresence>
              </ul>
            </section>
          )}

          {/* Active & Historical Loans */}
          {activeAndPastLoans.length > 0 && (
            <section className="space-y-3">
              <h2 className="font-medium text-mute uppercase tracking-wider text-[11px]">
                Active & Returned Loans
              </h2>
              <ul className="space-y-3">
                <AnimatePresence mode="popLayout">
                  {activeAndPastLoans.map((loan) => (
                    <LoanRow key={loan._id} loan={loan} role="owner" />
                  ))}
                </AnimatePresence>
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
