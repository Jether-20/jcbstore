import { beforeEach, describe, expect, it, vi } from "vitest";

// US-32: refundOrder and refundOrderAction with the database, session and cache mocked. The
// transaction runs its callback with the same mocked client.
const mocks = vi.hoisted(() => ({
  queryRaw: vi.fn(),
  order: { update: vi.fn(), findUnique: vi.fn() },
  payout: { findFirst: vi.fn() },
  merchantOrder: { updateMany: vi.fn(), findMany: vi.fn() },
  setting: { findUniqueOrThrow: vi.fn() },
  merchantEarning: { updateMany: vi.fn() },
  commission: { updateMany: vi.fn() },
  requireAdmin: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => {
  const client = {
    $queryRaw: mocks.queryRaw,
    order: mocks.order,
    payout: mocks.payout,
    merchantOrder: mocks.merchantOrder,
    setting: mocks.setting,
    merchantEarning: mocks.merchantEarning,
    commission: mocks.commission,
  };
  return { prisma: { ...client, $transaction: (fn: (tx: typeof client) => unknown) => fn(client) } };
});
vi.mock("@/server/auth/session", () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
const { checkFlaggedRefund, checkRefund, recordFlaggedRefund, refundOrder } =
  await import("@/server/services/admin-orders");
const { checkFlaggedRefundAction, checkRefundAction, recordFlaggedRefundAction, refundOrderAction } =
  await import("@/app/admin/orders/actions");
/** US-43: the admin and the GCash reference saved with the refund. */
const BY = { adminId: "admin-1", reference: "REF1234567" };

const ORDER_ID = "019b1d2e-3f40-7a00-8000-000000000001";
const NUMBER = "JCB-20261221-0001";
const NOW = new Date("2026-12-21T03:00:00Z");
const row = (status: string, amount_centavos: number, payout_id: string | null = null) => ({
  status,
  payout_id,
  amount_centavos,
});
/** The raw queries: the order row, then its earnings, then its commissions. */
let orderRows: unknown[];
let earningRows: unknown[];
let commissionRows: unknown[];
const sqlOf = (call: unknown[]) => (call[0] as TemplateStringsArray).join("?");
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  orderRows = [{ id: ORDER_ID, status: "PAID" }];
  earningRows = [row("PENDING", 80_000), row("PENDING", 20_000)];
  commissionRows = [row("PENDING", 5_000)];
  mocks.queryRaw.mockImplementation(async (strings: TemplateStringsArray) => {
    const sql = strings.join("?");
    if (sql.includes("FROM orders")) return orderRows;
    return sql.includes("FROM merchant_earnings") ? earningRows : commissionRows;
  });
  mocks.order.update.mockResolvedValue({});
  mocks.payout.findFirst.mockResolvedValue(null);
  mocks.merchantOrder.updateMany.mockResolvedValue({ count: 2 });
  // A 24-hour return window (US-44); one merchant order not delivered yet, one delivered an hour ago.
  mocks.setting.findUniqueOrThrow.mockResolvedValue({ returnWindowDays: 1 });
  mocks.merchantOrder.findMany.mockResolvedValue([
    { deliveredAt: null },
    { deliveredAt: new Date(NOW.getTime() - 60 * 60 * 1000) },
  ]);
  mocks.merchantEarning.updateMany.mockResolvedValue({ count: 2 });
  mocks.commission.updateMany.mockResolvedValue({ count: 1 });
  mocks.requireAdmin.mockResolvedValue({ id: "admin-1" });
});

describe("refundOrder (US-32)", () => {
  it("locks the order, then its items, and refunds the whole order", async () => {
    expect(await refundOrder(NUMBER, BY, NOW)).toEqual({
      ok: true,
      orderId: ORDER_ID,
      reversed: 3,
      paidItems: 0,
      paidCentavos: 0,
    });
    const sql = mocks.queryRaw.mock.calls.map(sqlOf);
    expect(sql[0]).toMatch(/FROM orders WHERE order_number = \? FOR UPDATE/);
    expect(sql[1]).toMatch(/FROM merchant_earnings e[\s\S]*?ORDER BY e\.id FOR UPDATE OF e/);
    expect(sql[2]).toMatch(/FROM commissions c[\s\S]*?ORDER BY c\.id FOR UPDATE OF c/);
    expect(mocks.queryRaw.mock.calls[0][1]).toBe(NUMBER);
    expect(mocks.order.update).toHaveBeenCalledWith({
      where: { id: ORDER_ID },
      data: { status: "REFUNDED", refundedAt: NOW, refundedById: "admin-1", refundReference: "REF1234567" },
    });
  });

  it("sets every merchant order REFUNDED with no status condition, so a ship or deliver cannot win", async () => {
    await refundOrder(NUMBER, BY, NOW);
    expect(mocks.merchantOrder.updateMany).toHaveBeenCalledWith({
      where: { orderId: ORDER_ID },
      data: { status: "REFUNDED" },
    });
  });

  it("reverses every item that is not PAID with one updateMany each", async () => {
    await refundOrder(NUMBER, BY, NOW);
    const where = { merchantOrder: { orderId: ORDER_ID }, status: { not: "PAID" } };
    expect(mocks.merchantEarning.updateMany).toHaveBeenCalledWith({ where, data: { status: "REVERSED" } });
    expect(mocks.commission.updateMany).toHaveBeenCalledWith({ where, data: { status: "REVERSED" } });
  });

  it("refuses an order with an APPROVED or PAID item, whatever the clock says (US-44 review L1)", async () => {
    for (const items of [[row("APPROVED", 80_000)], [row("PAID", 80_000, "p-1")], [row("APPROVED", 5_000, "p-3")]]) {
      earningRows = items;
      expect(await refundOrder(NUMBER, BY, NOW)).toEqual({ ok: false, reason: "RETURN_WINDOW_CLOSED" });
    }
    expect(mocks.order.update).not.toHaveBeenCalled();
    expect(mocks.merchantEarning.updateMany).not.toHaveBeenCalled();
  });

  it("refuses while an item is in a REQUESTED payout and changes nothing", async () => {
    // Not reachable through the app since US-44 (a claimed item is APPROVED); kept as a second guard.
    commissionRows = [row("PENDING", 5_000, "p-3")];
    expect(await refundOrder(NUMBER, BY, NOW)).toEqual({ ok: false, reason: "IN_PAYOUT_REQUEST" });
    expect(mocks.order.update).not.toHaveBeenCalled();
    expect(mocks.merchantOrder.updateMany).not.toHaveBeenCalled();
    expect(mocks.merchantEarning.updateMany).not.toHaveBeenCalled();
  });

  it("refuses an order that is not PAID, before locking any item", async () => {
    for (const status of ["PENDING", "CANCELLED", "REFUNDED"]) {
      mocks.queryRaw.mockClear();
      orderRows = [{ id: ORDER_ID, status }];
      expect(await refundOrder(NUMBER, BY, NOW)).toEqual({ ok: false, reason: "NOT_PAID" });
      expect(mocks.queryRaw).toHaveBeenCalledTimes(1);
    }
    expect(mocks.order.update).not.toHaveBeenCalled();
  });

  it("refuses once a merchant order was delivered 24 hours ago or more, checked after the item locks (US-44)", async () => {
    for (const hoursAgo of [24, 100]) {
      mocks.queryRaw.mockClear();
      mocks.merchantOrder.findMany.mockResolvedValue([
        { deliveredAt: new Date(NOW.getTime() - 60 * 60 * 1000) },
        { deliveredAt: new Date(NOW.getTime() - hoursAgo * 60 * 60 * 1000) },
      ]);
      expect(await refundOrder(NUMBER, BY, NOW)).toEqual({ ok: false, reason: "RETURN_WINDOW_CLOSED" });
      expect(mocks.queryRaw).toHaveBeenCalledTimes(3);
    }
    expect(mocks.merchantOrder.findMany).toHaveBeenCalledWith({
      where: { orderId: ORDER_ID },
      select: { deliveredAt: true },
    });
    expect(mocks.order.update).not.toHaveBeenCalled();
    expect(mocks.merchantEarning.updateMany).not.toHaveBeenCalled();
  });

  it("reads the return window setting inside the transaction (US-44)", async () => {
    mocks.setting.findUniqueOrThrow.mockResolvedValue({ returnWindowDays: 7 });
    mocks.merchantOrder.findMany.mockResolvedValue([{ deliveredAt: new Date(NOW.getTime() - 100 * 60 * 60 * 1000) }]);
    expect(await refundOrder(NUMBER, BY, NOW)).toMatchObject({ ok: true });
  });

  it("refunds an order with nothing delivered yet (US-44)", async () => {
    mocks.merchantOrder.findMany.mockResolvedValue([{ deliveredAt: null }]);
    expect(await refundOrder(NUMBER, BY, NOW)).toMatchObject({ ok: true });
  });

  it("refuses an unknown order", async () => {
    orderRows = [];
    expect(await refundOrder(NUMBER, BY, NOW)).toEqual({ ok: false, reason: "NOT_FOUND" });
  });

  it("lets a database error through so the transaction is undone, without retrying", async () => {
    mocks.commission.updateMany.mockRejectedValue(new Error("connection lost"));
    await expect(refundOrder(NUMBER, BY, NOW)).rejects.toThrow("connection lost");
    expect(mocks.order.update).toHaveBeenCalledTimes(1);
  });

  it("retries once after a deadlock (security review L1)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.commission.updateMany.mockRejectedValueOnce(Object.assign(new Error("tx failed"), { code: "P2034" }));
    expect(await refundOrder(NUMBER, BY, NOW)).toMatchObject({ ok: true, reversed: 3 });
    expect(mocks.order.update).toHaveBeenCalledTimes(2);
  });

  it("gives up after a second deadlock", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const deadlock = Object.assign(new Error("raw query failed"), { meta: { code: "40P01" } });
    mocks.commission.updateMany.mockRejectedValue(deadlock);
    await expect(refundOrder(NUMBER, BY, NOW)).rejects.toBe(deadlock);
    expect(mocks.order.update).toHaveBeenCalledTimes(2);
  });
});

describe("refundOrderAction (US-32)", () => {
  // The action refunds at the real time, so the delivery is an hour before now.
  beforeEach(() => {
    mocks.merchantOrder.findMany.mockResolvedValue([{ deliveredAt: new Date(Date.now() - 60 * 60 * 1000) }]);
  });

  it("refunds the order, logs it and refreshes every affected page", async () => {
    expect(await refundOrderAction(undefined, form({ orderNumber: NUMBER, reference: "1234 567 890123" }))).toEqual({
      ok: true,
      message: `Order ${NUMBER} refunded with GCash reference 1234567890123.`,
    });
    const log = JSON.parse((console.info as unknown as { mock: { calls: string[][] } }).mock.calls[0][0]);
    expect(log).toMatchObject({
      event: "order.refunded",
      adminId: "admin-1",
      orderId: ORDER_ID,
      reversed: 3,
      reference: "1234567890123",
    });
    expect(mocks.order.update.mock.calls[0][0].data).toMatchObject({
      refundedById: "admin-1",
      refundReference: "1234567890123",
    });
    for (const path of ["/admin", "/merchant", "/affiliate", "/account/orders"]) {
      expect(mocks.revalidatePath).toHaveBeenCalledWith(path, "layout");
    }
  });

  it("checks the admin before anything else", async () => {
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT"));
    await expect(
      refundOrderAction(undefined, form({ orderNumber: NUMBER, reference: "1234 567 890123" })),
    ).rejects.toThrow("REDIRECT");
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it("refuses a bad order number or an extra field without touching the database", async () => {
    for (const fields of <Record<string, string>[]>[
      { orderNumber: "x' OR 1=1", reference: "REF1234567" },
      { orderNumber: NUMBER, reference: "REF1234567", status: "PAID" },
      {},
    ]) {
      expect(await refundOrderAction(undefined, form(fields))).toEqual({
        error: "This order no longer exists. Refresh the page.",
      });
    }
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it("explains a refusal and logs it", async () => {
    commissionRows = [row("PENDING", 5_000, "p-3")];
    const result = await refundOrderAction(undefined, form({ orderNumber: NUMBER, reference: "1234 567 890123" }));
    expect(result?.error).toMatch(/payout request.*keep the GCash receipt/);
    const log = JSON.parse((console.info as unknown as { mock: { calls: string[][] } }).mock.calls[0][0]);
    expect(log).toMatchObject({ event: "order.refund_refused", reason: "IN_PAYOUT_REQUEST" });
    // Only the stale order page is refreshed, so it shows the blocked state.
    expect(mocks.revalidatePath.mock.calls).toEqual([[`/admin/orders/${NUMBER}`]]);
  });

  it("explains a closed return window (US-44)", async () => {
    mocks.merchantOrder.findMany.mockResolvedValue([{ deliveredAt: new Date("2026-12-01T00:00:00Z") }]);
    const result = await refundOrderAction(undefined, form({ orderNumber: NUMBER, reference: "1234 567 890123" }));
    expect(result?.error).toMatch(
      /^The return window of this order has ended\. It can no longer be refunded\. It was not refunded\./,
    );
    const log = JSON.parse((console.info as unknown as { mock: { calls: string[][] } }).mock.calls[0][0]);
    expect(log).toMatchObject({ event: "order.refund_refused", reason: "RETURN_WINDOW_CLOSED" });
  });

  it("reports an unexpected failure without details", async () => {
    mocks.queryRaw.mockRejectedValue(new Error("connection lost"));
    expect(await refundOrderAction(undefined, form({ orderNumber: NUMBER, reference: "1234 567 890123" }))).toEqual({
      error:
        "Could not refund the order. Please try again. If you already sent the money, keep the GCash receipt: this attempt is logged with your reference.",
      reference: "1234 567 890123",
    });
  });

  it("asks for a GCash reference and keeps what was typed (US-43)", async () => {
    for (const reference of ["", "123", "has space!", "x".repeat(31)]) {
      expect(await refundOrderAction(undefined, form({ orderNumber: NUMBER, reference }))).toEqual({
        referenceError: "Enter the GCash reference number: 6 to 30 letters, digits or dashes.",
        reference,
      });
    }
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it("keeps a reused reference in the dialog to be fixed (US-43)", async () => {
    mocks.order.update.mockRejectedValue(
      Object.assign(new Error("unique"), {
        code: "P2002",
        meta: { driverAdapterError: { cause: { constraint: { index: "orders_refund_reference_key" } } } },
      }),
    );
    expect(await refundOrderAction(undefined, form({ orderNumber: NUMBER, reference: "ref-777777" }))).toEqual({
      referenceError: "This reference is already saved on another refund or a payout. Check the GCash receipt.",
      reference: "ref-777777",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("refund reference checks (US-43 security review L1, L2)", () => {
  it("refuses a reference already saved on a payout, before saving", async () => {
    mocks.payout.findFirst.mockResolvedValue({ id: "p-1" });
    expect(await refundOrder(NUMBER, BY, NOW)).toEqual({ ok: false, reason: "DUPLICATE_REFERENCE" });
    expect(mocks.payout.findFirst).toHaveBeenCalledWith({ where: { reference: "REF1234567" }, select: { id: true } });
    expect(mocks.order.update).not.toHaveBeenCalled();
  });

  it("does not report another unique violation as a reused reference", async () => {
    const other = Object.assign(new Error("unique"), {
      code: "P2002",
      meta: { driverAdapterError: { cause: { constraint: { index: "orders_order_number_key" } } } },
    });
    mocks.order.update.mockRejectedValue(other);
    await expect(refundOrder(NUMBER, BY, NOW)).rejects.toBe(other);
  });
});

describe("checkRefund and checkRefundAction (US-43 security review M1)", () => {
  const order = (status: string, deliveredAt: Date | null, earning = { status: "PENDING", payoutId: null }) => ({
    status,
    merchantOrders: [{ deliveredAt, earning: { ...earning, amountCentavos: 1_000 }, commission: null }],
  });

  it("says ready with the window end, without locking or writing", async () => {
    mocks.order.findUnique.mockResolvedValue(order("PAID", new Date(NOW.getTime() - 60 * 60 * 1000)));
    expect(await checkRefund(NUMBER, NOW)).toEqual({ ok: true, windowEndsAt: new Date(NOW.getTime() + 23 * 3600_000) });
    expect(mocks.queryRaw).not.toHaveBeenCalled();
    expect(mocks.order.update).not.toHaveBeenCalled();
  });

  it("gives the same reasons as the refund", async () => {
    mocks.order.findUnique.mockResolvedValue(null);
    expect(await checkRefund(NUMBER, NOW)).toEqual({ ok: false, reason: "NOT_FOUND" });
    mocks.order.findUnique.mockResolvedValue(order("REFUNDED", null));
    expect(await checkRefund(NUMBER, NOW)).toEqual({ ok: false, reason: "NOT_PAID" });
    mocks.order.findUnique.mockResolvedValue(order("PAID", new Date(NOW.getTime() - 2 * 86_400_000)));
    expect(await checkRefund(NUMBER, NOW)).toEqual({ ok: false, reason: "RETURN_WINDOW_CLOSED" });
    mocks.order.findUnique.mockResolvedValue(order("PAID", null, { status: "PENDING", payoutId: "p-1" } as never));
    expect(await checkRefund(NUMBER, NOW)).toEqual({ ok: false, reason: "IN_PAYOUT_REQUEST" });
  });

  it("the action checks the admin and says ready", async () => {
    mocks.order.findUnique.mockResolvedValue(order("PAID", new Date(Date.now() - 60 * 60 * 1000)));
    expect(await checkRefundAction(NUMBER)).toMatchObject({ ready: true });
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT"));
    await expect(checkRefundAction(NUMBER)).rejects.toThrow("REDIRECT");
  });

  it("the action refuses to start with less than 15 minutes of window left", async () => {
    mocks.order.findUnique.mockResolvedValue(order("PAID", new Date(Date.now() - 86_400_000 + 10 * 60 * 1000)));
    expect(await checkRefundAction(NUMBER)).toEqual({
      ready: false,
      error: "The return window ends in less than 15 minutes, too soon to send the money and refund. Do not send it.",
    });
  });

  it("the action refuses a bad order number without a query", async () => {
    expect(await checkRefundAction("x' OR 1=1")).toEqual({
      ready: false,
      error: "This order no longer exists. Refresh the page.",
    });
    expect(mocks.order.findUnique).not.toHaveBeenCalled();
  });
});

describe("flagged order refund (US-41, FR-ORD-11)", () => {
  const flagged = (status = "PENDING", due: number | null = 33_000) => {
    orderRows = [{ id: ORDER_ID, status, refund_due_centavos: due }];
  };

  it("locks the order, then saves REFUNDED with the admin and reference and refunds its merchant orders", async () => {
    flagged();
    expect(await recordFlaggedRefund(NUMBER, BY, NOW)).toEqual({
      ok: true,
      orderId: ORDER_ID,
      refundDueCentavos: 33_000,
    });
    expect(sqlOf(mocks.queryRaw.mock.calls[0])).toMatch(/FROM orders WHERE order_number = \? FOR UPDATE/);
    expect(mocks.order.update).toHaveBeenCalledWith({
      where: { id: ORDER_ID },
      data: { status: "REFUNDED", refundedAt: NOW, refundedById: "admin-1", refundReference: "REF1234567" },
    });
    expect(mocks.merchantOrder.updateMany).toHaveBeenCalledWith({
      where: { orderId: ORDER_ID },
      data: { status: "REFUNDED" },
    });
    // Never paid in the shop: nothing to reverse.
    expect(mocks.merchantEarning.updateMany).not.toHaveBeenCalled();
    expect(mocks.commission.updateMany).not.toHaveBeenCalled();
  });

  it("refuses an order that is not flagged or no longer PENDING, and a missing one", async () => {
    for (const [status, due] of [
      ["PENDING", null],
      ["REFUNDED", 33_000],
      ["PAID", 33_000],
    ] as const) {
      flagged(status, due);
      expect(await recordFlaggedRefund(NUMBER, BY, NOW)).toEqual({ ok: false, reason: "NOT_FLAGGED" });
    }
    orderRows = [];
    expect(await recordFlaggedRefund(NUMBER, BY, NOW)).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(mocks.order.update).not.toHaveBeenCalled();
  });

  it("refuses a reference saved on a payout or on another refund", async () => {
    flagged();
    mocks.payout.findFirst.mockResolvedValue({ id: "p-1" });
    expect(await recordFlaggedRefund(NUMBER, BY, NOW)).toEqual({ ok: false, reason: "DUPLICATE_REFERENCE" });
    mocks.payout.findFirst.mockResolvedValue(null);
    mocks.order.update.mockRejectedValue(
      Object.assign(new Error("unique"), {
        code: "P2002",
        meta: { driverAdapterError: { cause: { constraint: { index: "orders_refund_reference_key" } } } },
      }),
    );
    expect(await recordFlaggedRefund(NUMBER, BY, NOW)).toEqual({ ok: false, reason: "DUPLICATE_REFERENCE" });
  });

  it("checks read-only whether the order still waits for a refund", async () => {
    mocks.order.findUnique.mockResolvedValue({ status: "PENDING", refundDueCentavos: 33_000 });
    expect(await checkFlaggedRefund(NUMBER)).toEqual({ ok: true, refundDueCentavos: 33_000 });
    mocks.order.findUnique.mockResolvedValue({ status: "REFUNDED", refundDueCentavos: 33_000 });
    expect(await checkFlaggedRefund(NUMBER)).toEqual({ ok: false, reason: "NOT_FLAGGED" });
    mocks.order.findUnique.mockResolvedValue(null);
    expect(await checkFlaggedRefund(NUMBER)).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });

  it("the check action is for admins and gives the amount to send", async () => {
    mocks.order.findUnique.mockResolvedValue({ status: "PENDING", refundDueCentavos: 33_000 });
    expect(await checkFlaggedRefundAction(NUMBER)).toEqual({ ready: true, amount: "₱330.00" });
    expect(await checkFlaggedRefundAction("x' OR 1=1")).toMatchObject({ ready: false });
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT"));
    await expect(checkFlaggedRefundAction(NUMBER)).rejects.toThrow("REDIRECT");
  });

  it("the record action logs, refreshes and confirms", async () => {
    flagged();
    expect(await recordFlaggedRefundAction(undefined, form({ orderNumber: NUMBER, reference: "abc 123 456" }))).toEqual(
      {
        ok: true,
        message: `Refund of order ${NUMBER} recorded with GCash reference ABC123456.`,
      },
    );
    const log = JSON.parse((console.info as unknown as { mock: { calls: string[][] } }).mock.calls[0][0]);
    expect(log).toMatchObject({
      event: "order.flagged_refund_recorded",
      adminId: "admin-1",
      orderNumber: NUMBER,
      reference: "ABC123456",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin", "layout");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/account/orders", "layout");
  });

  it("the record action keeps a bad reference in the dialog and explains a refusal", async () => {
    expect(await recordFlaggedRefundAction(undefined, form({ orderNumber: NUMBER, reference: "12" }))).toEqual({
      referenceError: "Enter the GCash reference number: 6 to 30 letters, digits or dashes.",
      reference: "12",
    });
    flagged("REFUNDED");
    const result = await recordFlaggedRefundAction(undefined, form({ orderNumber: NUMBER, reference: "REF1234567" }));
    expect(result?.error).toMatch(/no longer waits for a refund.*keep the GCash receipt/);
    expect(mocks.revalidatePath.mock.calls).toEqual([[`/admin/orders/${NUMBER}`]]);
  });

  it("the record action refuses extra fields and checks the admin first", async () => {
    expect(
      await recordFlaggedRefundAction(
        undefined,
        form({ orderNumber: NUMBER, reference: "REF1234567", status: "PAID" }),
      ),
    ).toEqual({ error: "This order no longer exists. Refresh the page." });
    mocks.requireAdmin.mockRejectedValue(new Error("REDIRECT"));
    await expect(
      recordFlaggedRefundAction(undefined, form({ orderNumber: NUMBER, reference: "REF1234567" })),
    ).rejects.toThrow("REDIRECT");
    expect(mocks.queryRaw).not.toHaveBeenCalled();
  });
});
