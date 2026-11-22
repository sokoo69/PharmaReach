import { ConsoleSmsProvider } from "./console";
import type { SmsProvider } from "./types";

export type { SmsProvider } from "./types";

let provider: SmsProvider | undefined;

/** Selected by SMS_PROVIDER. The console provider is refused in production. */
export function getSmsProvider(): SmsProvider {
  if (provider) return provider;
  const name = process.env.SMS_PROVIDER ?? "console";
  switch (name) {
    case "console":
      if (process.env.NODE_ENV === "production" && process.env.ALLOW_CONSOLE_SMS !== "true") {
        throw new Error("SMS_PROVIDER=console is not allowed in production");
      }
      provider = new ConsoleSmsProvider();
      return provider;
    default:
      throw new Error(`Unknown SMS_PROVIDER: ${name}`);
  }
}
