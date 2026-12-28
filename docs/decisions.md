# LendLoop — Architecture Decision Records

This document summarizes the key architectural, security, and integration decisions made for LendLoop.

## 1. Backend as the Single Source of Truth (Convex)
- **Decision:** All authentication, role checks (`requireUser`, `requireAdmin`, `assertOwner`), ownership derivation (`ownerId` from the tool record, never from client input), and loan state transitions live in Convex functions.
- **Why:** Client-side route guards (`src/proxy.ts`) and hidden buttons improve UX, but cannot be trusted for authorization. Keeping enforcement inside Convex transactions prevents race conditions and IDOR/privilege-escalation bugs.

## 2. Data Minimization & PII Isolation
- **Decision:**
  - `tools.publicList` projects only `{ _id, name, category }`.
  - `users.me` and loan queries never return `email` to the client.
  - `automation.buildPayload` sends n8n only the single recipient's name/email, counterpart display name, tool name, event name, and date range—never descriptions, conditions, or internal role flags.
- **Why:** Limits blast radius if a public endpoint, browser session, or downstream automation integration is exposed.

## 3. Asymmetric Integration Security (Outbound HMAC vs. Inbound Bearer)
- **Decision:**
  - **Convex → n8n (outbound):** `HMAC-SHA256(secret, timestamp + "." + rawBody)` with a 5-minute timestamp replay window verified via Node `crypto.timingSafeEqual` in n8n.
  - **n8n → Convex (inbound):** `Authorization: Bearer <AUTOMATION_API_KEY>` verified with a constant-time XOR comparison helper in `convex/http.ts`.
- **Trade-off & Production Upgrade:** A static Bearer token keeps local n8n HTTP Request credential setup simple and avoids custom signing Code nodes before every HTTP call. In production, inbound endpoints should be upgraded to mutual HMAC-SHA256 signing with timestamp replay checks and dual-key rotation via Secrets Manager.

## 4. Deterministic Idempotency & Monotonic Event Status
- **Decision:**
  - Notification events use key `<loanId>:<event>`.
  - Daily overdue reminders use key `<loanId>:reminder:<YYYY-MM-DD>`.
  - `automation.record` treats `sent` as terminal and never downgrades it on duplicate or late-arriving calls.
- **Why:** At-least-once delivery (Convex retries + n8n retries) guarantees transient failures recover, while deterministic keys prevent duplicate emails or duplicate rows.

## 5. Visible Failures Over Silent Drops
- **Decision:**
  - Missing `N8N_WEBHOOK_URL` / `N8N_WEBHOOK_SECRET` and missing recipient emails are explicitly recorded as `status: "failed"` with a concise `detail` in `automationEvents`.
  - n8n reminder failure write-backs use `JSON.stringify(...)` so special characters in error messages cannot break the JSON body.
  - `errorWorkflow` is bound in the n8n UI after import rather than hardcoded to a node UUID.

## 6. Denormalized `ownerId` on `loans`
- **Decision:** Store `ownerId` directly on `loans` (derived server-side from `tool.ownerId` at request time).
- **Why:** Enables O(log n) indexed queries for incoming requests (`by_owner`) without scanning every loan and joining tools.
