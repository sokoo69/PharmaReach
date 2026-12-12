import { StubGateway } from "./stub";
import type { GatewayProvider, PaymentGateway } from "./types";

export type { GatewayProvider, PaymentGateway } from "./types";
export { setStubOutcome } from "./stub";

export const GATEWAY_PROVIDERS = ["SSLCOMMERZ", "BKASH"] as const satisfies GatewayProvider[];

/** True when payments are simulated. Refused in production unless ALLOW_STUB_PAYMENTS=true. */
export const stubPayments = (): boolean =>
  (process.env.PAYMENT_GATEWAY || "stub") === "stub" &&
  (process.env.NODE_ENV !== "production" || process.env.ALLOW_STUB_PAYMENTS === "true");

/** PAYMENT_GATEWAY=stub is the only mode until the SSLCommerz / bKash clients are written. */
export function getPaymentGateway(provider: GatewayProvider): PaymentGateway {
  if (stubPayments()) return new StubGateway(provider);
  throw new Error(`No payment gateway configured for ${provider}`);
}
