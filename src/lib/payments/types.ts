/** Payment gateway abstraction for subscriptions. SSLCommerz and bKash implement this. */
export type GatewayProvider = "SSLCOMMERZ" | "BKASH";

export type CheckoutRequest = {
  /** Our unique transaction id. */
  reference: string;
  /** BDT, Decimal string with 2 places. */
  amount: string;
  description: string;
  customer: { name: string; email: string | null; phone: string | null };
};

export type CheckoutSession = {
  /** Where to send the payer. */
  redirectUrl: string;
  /** The gateway's id for this payment, if it gives one up front. */
  gatewayRef: string | null;
};

export type VerifyResult =
  | { status: "PENDING" }
  | { status: "FAILED" }
  /** amount: what the gateway says was paid; the caller compares it with the invoice. */
  | { status: "PAID"; amount: string; gatewayRef: string };

export interface PaymentGateway {
  readonly provider: GatewayProvider;
  createCheckout(request: CheckoutRequest): Promise<CheckoutSession>;
  /** Asks the gateway itself; what the browser says after returning is never trusted. */
  verify(payment: { reference: string; gatewayRef: string | null }): Promise<VerifyResult>;
}
