import { getRedis } from "@/lib/redis";
import type {
  CheckoutRequest,
  CheckoutSession,
  GatewayProvider,
  PaymentGateway,
  VerifyResult,
} from "./types";

const TTL_SEC = 60 * 60;
const key = (reference: string) => `stub-payment:${reference}`;

/**
 * Stand-in for SSLCommerz and bKash: no money moves. The payer lands on our own /subscription/pay
 * page and picks the outcome, which is kept in Redis for verify(). Never enabled in production
 * unless ALLOW_STUB_PAYMENTS=true (see ./index.ts).
 */
export class StubGateway implements PaymentGateway {
  constructor(readonly provider: GatewayProvider) {}

  async createCheckout({ reference, amount }: CheckoutRequest): Promise<CheckoutSession> {
    await getRedis().set(key(reference), JSON.stringify({ amount, paid: null }), "EX", TTL_SEC);
    return {
      redirectUrl: `/subscription/pay?reference=${encodeURIComponent(reference)}`,
      gatewayRef: null,
    };
  }

  async verify({ reference }: { reference: string }): Promise<VerifyResult> {
    const raw = await getRedis().get(key(reference));
    if (!raw) return { status: "FAILED" }; // never started here, or left for over an hour
    const { amount, paid } = JSON.parse(raw) as { amount: string; paid: boolean | null };
    if (paid === null) return { status: "PENDING" };
    return paid
      ? { status: "PAID", amount, gatewayRef: `STUB-${reference}` }
      : { status: "FAILED" };
  }
}

/** What the payer pressed on the stub page. */
export async function setStubOutcome(reference: string, paid: boolean): Promise<void> {
  const raw = await getRedis().get(key(reference));
  if (!raw) return;
  const { amount } = JSON.parse(raw) as { amount: string };
  await getRedis().set(key(reference), JSON.stringify({ amount, paid }), "EX", TTL_SEC);
}
