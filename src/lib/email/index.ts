import { ConsoleEmailProvider } from "./console";
import type { EmailProvider } from "./types";

export type { EmailMessage, EmailProvider } from "./types";

let provider: EmailProvider | undefined;

/** Selected by EMAIL_PROVIDER. The console provider is refused in production. */
export function getEmailProvider(): EmailProvider {
  if (provider) return provider;
  const name = process.env.EMAIL_PROVIDER || "console";
  switch (name) {
    case "console":
      if (process.env.NODE_ENV === "production" && process.env.ALLOW_CONSOLE_EMAIL !== "true") {
        throw new Error("EMAIL_PROVIDER=console is not allowed in production");
      }
      provider = new ConsoleEmailProvider();
      return provider;
    default:
      throw new Error(`Unknown EMAIL_PROVIDER: ${name}`);
  }
}
