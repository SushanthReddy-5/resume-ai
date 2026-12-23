import { createHmac, timingSafeEqual } from "node:crypto";

export type CapturedPayment = {
  status?: string;
  order_id?: string;
  amount?: number | string;
  currency?: string;
};

export function verifyRazorpayHmac(message: string, signature: string, secret: string) {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(message).digest();
  const received = Buffer.from(signature, "hex");
  return expected.length === received.length && timingSafeEqual(expected, received);
}

export function isCapturedPayment(
  payment: CapturedPayment,
  expectedAmount: number,
  expectedOrderId?: string,
) {
  return payment.status === "captured" &&
    Number(payment.amount) === expectedAmount &&
    payment.currency === "INR" &&
    (!expectedOrderId || payment.order_id === expectedOrderId);
}

export function jobHunterEntitlementStatus(event: string): string | null {
  if (["subscription.activated", "subscription.authenticated", "subscription.charged", "subscription.resumed"].includes(event)) return "active";
  if (event === "subscription.pending") return "pending";
  if (event === "subscription.halted") return "past_due";
  if (event === "subscription.paused") return "paused";
  if (event === "subscription.completed") return "expired";
  if (event === "subscription.cancelled") return "cancelled";
  return null;
}

export function entitlementAllowsAccess(status: string, expiresAt: string | null | undefined, now = Date.now()) {
  if (status === "active") {
    if (!expiresAt) return true;
    const expiry = new Date(expiresAt).getTime();
    return Number.isFinite(expiry) && expiry > now;
  }
  if (status === "cancelled" && expiresAt) {
    const expiry = new Date(expiresAt).getTime();
    return Number.isFinite(expiry) && expiry > now;
  }
  return false;
}
