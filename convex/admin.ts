import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./lib/auth";

export const allLoans = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(200);
    const toolIds = [...new Set(loans.map((l) => l.toolId))];
    const userIds = [
      ...new Set(loans.flatMap((l) => [l.ownerId, l.borrowerId])),
    ];

    const [toolEntries, userEntries] = await Promise.all([
      Promise.all(
        toolIds.map(
          async (id): Promise<[Id<"tools">, Doc<"tools"> | null]> => [
            id,
            await ctx.db.get(id),
          ]
        )
      ),
      Promise.all(
        userIds.map(
          async (id): Promise<[Id<"users">, Doc<"users"> | null]> => [
            id,
            await ctx.db.get(id),
          ]
        )
      ),
    ]);

    const toolsById = new Map<Id<"tools">, Doc<"tools"> | null>(toolEntries);
    const usersById = new Map<Id<"users">, Doc<"users"> | null>(userEntries);

    return loans.map((l) => ({
      _id: l._id,
      status: l.status,
      startDate: l.startDate,
      endDate: l.endDate,
      toolName: toolsById.get(l.toolId)?.name ?? "Removed tool",
      owner: usersById.get(l.ownerId)?.name ?? "?",
      borrower: usersById.get(l.borrowerId)?.name ?? "?",
    }));
  },
});

export const lenders = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").take(200);
    return users.map((u) => ({
      _id: u._id,
      name: u.name,
      role: u.role,
      trustedLender: u.trustedLender,
    }));
  },
});

export const setTrusted = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});
