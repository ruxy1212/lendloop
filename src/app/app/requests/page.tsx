"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { LoanRow } from "@/components/loan-row";
import { AnimatePresence } from "motion/react";
import { CardSkeleton } from "@/components/card-skeleton";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";

export default function MyRequestsPage() {
  const me = useQuery(api.users.me);
  const requests = useQuery(api.loans.mine, me ? {} : "skip");

  return (
    <div className="space-y-6">
      {/* Header */}
      <PageHeader
        title="My requests"
        description="Tools you have requested or borrowed from neighbors"
      />

      {/* Requests List */}
      {requests === undefined ? (
        <CardSkeleton
          isLoading
          count={3}
          cardHeight={96}
          className="space-y-3"
        >
          {null}
        </CardSkeleton>
      ) : requests.length === 0 ? (
        <EmptyState
          title="No requests made yet"
          description="Explore neighborhood tools and borrow what you need."
          action={
            <Button href="/app" className="border border-transparent">
              Explore tools →
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          <AnimatePresence mode="popLayout">
            {requests.map((loan) => (
              <LoanRow key={loan._id} loan={loan} role="borrower" />
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}
