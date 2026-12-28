import { afterEach, describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";

const modules = import.meta.glob("./**/*.*s");

function createTest() {
  return convexTest(schema, modules);
}

function daysFromToday(offsetDays: number): string {
  const date = new Date(Date.now() + offsetDays * 86_400_000);
  return date.toISOString().slice(0, 10);
}

describe("LendLoop Automation, Idempotency, and Transactional Rules", () => {
  const originalKey = process.env.AUTOMATION_API_KEY;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.AUTOMATION_API_KEY;
    } else {
      process.env.AUTOMATION_API_KEY = originalKey;
    }
  });

  it("Admin removing a tool transactionally cancels pending and approved loans; owner blocked on approved", async () => {
    const t = createTest();

    const owner = t.withIdentity({
      tokenIdentifier: "owner_remove",
      name: "Alice",
      email: "alice@example.com",
    });
    const borrowerA = t.withIdentity({
      tokenIdentifier: "borrower_a",
      name: "Bob",
      email: "bob@example.com",
    });
    const borrowerB = t.withIdentity({
      tokenIdentifier: "borrower_b",
      name: "Charlie",
      email: "charlie@example.com",
    });
    const admin = t.withIdentity({
      tokenIdentifier: "admin_remove",
      name: "Moderator",
      email: "mod@example.com",
    });

    await owner.mutation(api.users.store, {});
    await borrowerA.mutation(api.users.store, {});
    await borrowerB.mutation(api.users.store, {});
    await admin.mutation(api.users.store, {});
    await t.mutation(internal.users.setRole, {
      email: "mod@example.com",
      role: "admin",
    });

    const toolId = await owner.mutation(api.tools.create, {
      name: "Table Saw",
      category: "power-tools",
      condition: "good",
      description: "Jobsite saw with stand.",
    });

    const approvedLoanId = await borrowerA.mutation(api.loans.request, {
      toolId,
      startDate: daysFromToday(1),
      endDate: daysFromToday(3),
    });
    await owner.mutation(api.loans.decide, {
      loanId: approvedLoanId,
      decision: "approve",
    });

    const pendingLoanId = await borrowerB.mutation(api.loans.request, {
      toolId,
      startDate: daysFromToday(10),
      endDate: daysFromToday(12),
    });

    // Non-admin owner cannot remove a tool with an approved loan
    await expect(
      owner.mutation(api.tools.remove, { toolId })
    ).rejects.toThrowError(
      expect.objectContaining({ data: { code: "ON_LOAN" } })
    );

    // Admin override deletes tool and cancels both loans atomically
    await admin.mutation(api.tools.remove, { toolId });

    const remainingTool = await t.run(async (ctx) => ctx.db.get(toolId));
    expect(remainingTool).toBeNull();

    const [approvedAfter, pendingAfter] = await t.run(async (ctx) =>
      Promise.all([ctx.db.get(approvedLoanId), ctx.db.get(pendingLoanId)])
    );
    expect(approvedAfter?.status).toBe("cancelled");
    expect(pendingAfter?.status).toBe("cancelled");
  });

  it("Admin can mark an overdue loan returned; unrelated user gets FORBIDDEN", async () => {
    const t = createTest();

    const owner = t.withIdentity({
      tokenIdentifier: "overdue_owner",
      name: "Owner",
      email: "owner-overdue@example.com",
    });
    const borrower = t.withIdentity({
      tokenIdentifier: "overdue_borrower",
      name: "Borrower",
      email: "borrower-overdue@example.com",
    });
    const stranger = t.withIdentity({
      tokenIdentifier: "overdue_stranger",
      name: "Stranger",
      email: "stranger@example.com",
    });
    const admin = t.withIdentity({
      tokenIdentifier: "overdue_admin",
      name: "Admin",
      email: "admin-overdue@example.com",
    });

    const ownerId = await owner.mutation(api.users.store, {});
    const borrowerId = await borrower.mutation(api.users.store, {});
    await stranger.mutation(api.users.store, {});
    await admin.mutation(api.users.store, {});
    await t.mutation(internal.users.setRole, {
      email: "admin-overdue@example.com",
      role: "admin",
    });

    const toolId = await owner.mutation(api.tools.create, {
      name: "Ladder",
      category: "other",
      condition: "good",
      description: "Aluminum extension ladder.",
    });

    const loanId = await t.run(async (ctx) =>
      ctx.db.insert("loans", {
        toolId,
        ownerId,
        borrowerId,
        startDate: daysFromToday(-5),
        endDate: daysFromToday(-2),
        status: "approved",
      })
    );

    await expect(
      stranger.mutation(api.loans.markReturned, { loanId })
    ).rejects.toThrowError(
      expect.objectContaining({ data: { code: "FORBIDDEN" } })
    );

    await admin.mutation(api.loans.markReturned, { loanId });
    const updated = await t.run(async (ctx) => ctx.db.get(loanId));
    expect(updated?.status).toBe("returned");
    expect(typeof updated?.returnedAt).toBe("number");
  });

  it("automation.record is idempotent and never downgrades sent status", async () => {
    const t = createTest();

    const owner = t.withIdentity({
      tokenIdentifier: "idem_owner",
      name: "Alice",
      email: "idem-owner@example.com",
    });
    const borrower = t.withIdentity({
      tokenIdentifier: "idem_borrower",
      name: "Bob",
      email: "idem-borrower@example.com",
    });
    await owner.mutation(api.users.store, {});
    await borrower.mutation(api.users.store, {});

    const toolId = await owner.mutation(api.tools.create, {
      name: "Router",
      category: "power-tools",
      condition: "good",
      description: "Plunge router.",
    });
    const loanId = await borrower.mutation(api.loans.request, {
      toolId,
      startDate: daysFromToday(2),
      endDate: daysFromToday(4),
    });

    const key = `${loanId}:reminder:${daysFromToday(0)}`;

    const first = await t.mutation(internal.automation.record, {
      loanId,
      kind: "overdue_reminder",
      idempotencyKey: key,
      status: "retrying",
      attempts: 1,
      detail: "temp error",
    });
    expect(first).toEqual({ duplicate: false });

    const promoted = await t.mutation(internal.automation.record, {
      loanId,
      kind: "overdue_reminder",
      idempotencyKey: key,
      status: "sent",
      attempts: 2,
    });
    expect(promoted).toEqual({ duplicate: false });

    const downgradeAttempt = await t.mutation(internal.automation.record, {
      loanId,
      kind: "overdue_reminder",
      idempotencyKey: key,
      status: "failed",
      attempts: 3,
      detail: "late failure",
    });
    expect(downgradeAttempt).toEqual({ duplicate: true });

    const stored = await t.run(async (ctx) =>
      ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", key))
        .unique()
    );
    expect(stored?.status).toBe("sent");
    expect(stored?.attempts).toBe(2);
  });

  it("automation.overdueLoans skips sent reminders and retries failed ones", async () => {
    const t = createTest();
    const today = daysFromToday(0);

    const owner = t.withIdentity({
      tokenIdentifier: "od_owner",
      name: "Alice",
      email: "od-owner@example.com",
    });
    const borrower = t.withIdentity({
      tokenIdentifier: "od_borrower",
      name: "Bob",
      email: "od-borrower@example.com",
    });
    const ownerId = await owner.mutation(api.users.store, {});
    const borrowerId = await borrower.mutation(api.users.store, {});

    const toolId = await owner.mutation(api.tools.create, {
      name: "Generator",
      category: "camping",
      condition: "good",
      description: "Portable inverter generator.",
    });

    const [sentLoanId, failedLoanId, futureLoanId] = await t.run(
      async (ctx) => {
        const s = await ctx.db.insert("loans", {
          toolId,
          ownerId,
          borrowerId,
          startDate: daysFromToday(-7),
          endDate: daysFromToday(-2),
          status: "approved",
        });
        const f = await ctx.db.insert("loans", {
          toolId,
          ownerId,
          borrowerId,
          startDate: daysFromToday(-6),
          endDate: daysFromToday(-1),
          status: "approved",
        });
        const fut = await ctx.db.insert("loans", {
          toolId,
          ownerId,
          borrowerId,
          startDate: daysFromToday(0),
          endDate: daysFromToday(2),
          status: "approved",
        });
        return [s, f, fut];
      }
    );

    await t.mutation(internal.automation.record, {
      loanId: sentLoanId,
      kind: "overdue_reminder",
      idempotencyKey: `${sentLoanId}:reminder:${today}`,
      status: "sent",
    });
    await t.mutation(internal.automation.record, {
      loanId: failedLoanId,
      kind: "overdue_reminder",
      idempotencyKey: `${failedLoanId}:reminder:${today}`,
      status: "failed",
      detail: "smtp timeout",
    });

    const overdue = await t.query(internal.automation.overdueLoans, { today });
    const ids = overdue.map((row) => row.loanId);
    expect(ids).toContain(failedLoanId);
    expect(ids).not.toContain(sentLoanId);
    expect(ids).not.toContain(futureLoanId);
  });

  it("automation.buildPayload minimizes fields and surfaces missing email explicitly", async () => {
    const t = createTest();

    const owner = t.withIdentity({
      tokenIdentifier: "bp_owner",
      name: "Alice",
      email: "bp-owner@example.com",
    });
    const borrower = t.withIdentity({
      tokenIdentifier: "bp_borrower",
      name: "Bob",
      email: "",
    });
    await owner.mutation(api.users.store, {});
    await borrower.mutation(api.users.store, {});

    const toolId = await owner.mutation(api.tools.create, {
      name: "Sander",
      category: "power-tools",
      condition: "worn",
      description: "Orbital sander with extra pads.",
    });
    const loanId = await borrower.mutation(api.loans.request, {
      toolId,
      startDate: daysFromToday(2),
      endDate: daysFromToday(4),
    });

    // request_created notifies owner (who has an email)
    const created = await t.query(internal.automation.buildPayload, {
      loanId,
      event: "request_created",
    });
    expect(created?.ok).toBe(true);
    if (created?.ok) {
      expect(Object.keys(created.payload).sort()).toEqual([
        "counterpartName",
        "endDate",
        "event",
        "eventId",
        "recipient",
        "startDate",
        "toolName",
      ]);
      expect(created.payload.recipient.email).toBe("bp-owner@example.com");
      expect(created.payload).not.toHaveProperty("description");
      expect(created.payload).not.toHaveProperty("condition");
    }

    // request_approved notifies borrower (who has no email)
    const approved = await t.query(internal.automation.buildPayload, {
      loanId,
      event: "request_approved",
    });
    expect(approved).toEqual({ ok: false, reason: "missing_email" });
  });

  it("HTTP endpoints enforce bearer auth, validate inputs, and return 200 on duplicates", async () => {
    process.env.AUTOMATION_API_KEY = "test-secret-key-for-http-endpoints";
    const t = createTest();
    const today = daysFromToday(0);

    // 1. Missing bearer token -> 401
    const unauth = await t.fetch(`/automation/overdue?today=${today}`, {
      method: "GET",
    });
    expect(unauth.status).toBe(401);

    // 2. Bad date query -> 400
    const badDate = await t.fetch("/automation/overdue?today=not-a-date", {
      method: "GET",
      headers: {
        authorization: "Bearer test-secret-key-for-http-endpoints",
      },
    });
    expect(badDate.status).toBe(400);

    // 3. Malformed idempotency key -> 400
    const badKey = await t.fetch("/automation/reminder-result", {
      method: "POST",
      headers: {
        authorization: "Bearer test-secret-key-for-http-endpoints",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        loanId: "fake",
        idempotencyKey: "wrong-format",
        status: "sent",
      }),
    });
    expect(badKey.status).toBe(400);

    // 4. Valid write-back + duplicate retry -> both 200, second has duplicate: true
    const owner = t.withIdentity({
      tokenIdentifier: "http_owner",
      name: "Alice",
      email: "http-owner@example.com",
    });
    const borrower = t.withIdentity({
      tokenIdentifier: "http_borrower",
      name: "Bob",
      email: "http-borrower@example.com",
    });
    await owner.mutation(api.users.store, {});
    await borrower.mutation(api.users.store, {});

    const toolId = await owner.mutation(api.tools.create, {
      name: "Hedge Trimmer",
      category: "garden",
      condition: "good",
      description: "Battery trimmer.",
    });
    const loanId = await borrower.mutation(api.loans.request, {
      toolId,
      startDate: daysFromToday(1),
      endDate: daysFromToday(2),
    });
    const idempotencyKey = `${loanId}:reminder:${today}`;

    const first = await t.fetch("/automation/reminder-result", {
      method: "POST",
      headers: {
        authorization: "Bearer test-secret-key-for-http-endpoints",
        "content-type": "application/json",
      },
      body: JSON.stringify({ loanId, idempotencyKey, status: "sent" }),
    });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true, duplicate: false });

    const second = await t.fetch("/automation/reminder-result", {
      method: "POST",
      headers: {
        authorization: "Bearer test-secret-key-for-http-endpoints",
        "content-type": "application/json",
      },
      body: JSON.stringify({ loanId, idempotencyKey, status: "sent" }),
    });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ ok: true, duplicate: true });
  });
});
