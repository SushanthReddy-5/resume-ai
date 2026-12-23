import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import {
  isCapturedPayment,
  entitlementAllowsAccess,
  jobHunterEntitlementStatus,
  verifyRazorpayHmac,
} from "../lib/payment-security.ts";

const secret = "mock-razorpay-test-secret";
const sign = (message: string) => createHmac("sha256", secret).update(message).digest("hex");

test("accepts valid order signatures and rejects altered values", () => {
  const message = "order_test_1|pay_test_1";
  assert.equal(verifyRazorpayHmac(message, sign(message), secret), true);
  assert.equal(verifyRazorpayHmac(`${message}|altered`, sign(message), secret), false);
  assert.equal(verifyRazorpayHmac(message, "not-a-hex-signature", secret), false);
  assert.equal(verifyRazorpayHmac(message, sign(message), "wrong-secret"), false);
});

test("accepts only captured INR payments for the expected amount and order", () => {
  const payment = { status: "captured", order_id: "order_test_1", amount: 19900, currency: "INR" };
  assert.equal(isCapturedPayment(payment, 19900, "order_test_1"), true);
  assert.equal(isCapturedPayment({ ...payment, amount: 199 }, 19900, "order_test_1"), false);
  assert.equal(isCapturedPayment({ ...payment, status: "authorized" }, 19900, "order_test_1"), false);
  assert.equal(isCapturedPayment({ ...payment, currency: "USD" }, 19900, "order_test_1"), false);
  assert.equal(isCapturedPayment({ ...payment, order_id: "another_order" }, 19900, "order_test_1"), false);
});

test("maps subscription events to conservative access states", () => {
  assert.equal(jobHunterEntitlementStatus("subscription.activated"), "active");
  assert.equal(jobHunterEntitlementStatus("subscription.charged"), "active");
  assert.equal(jobHunterEntitlementStatus("subscription.halted"), "past_due");
  assert.equal(jobHunterEntitlementStatus("subscription.paused"), "paused");
  assert.equal(jobHunterEntitlementStatus("subscription.cancelled"), "cancelled");
  assert.equal(jobHunterEntitlementStatus("subscription.completed"), "expired");
  assert.equal(jobHunterEntitlementStatus("payment.captured"), null);
});

test("honours subscription expiry and cancellation grace windows", () => {
  const now = Date.parse("2026-01-01T00:00:00.000Z");
  assert.equal(entitlementAllowsAccess("active", "2026-02-01T00:00:00.000Z", now), true);
  assert.equal(entitlementAllowsAccess("active", "2025-12-31T23:59:59.000Z", now), false);
  assert.equal(entitlementAllowsAccess("cancelled", "2026-02-01T00:00:00.000Z", now), true);
  assert.equal(entitlementAllowsAccess("cancelled", null, now), false);
  assert.equal(entitlementAllowsAccess("past_due", "2026-02-01T00:00:00.000Z", now), false);
});
