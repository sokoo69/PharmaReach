import type { SmsProvider } from "./types";

/** Dev only: prints the message to the server console instead of sending it. */
export class ConsoleSmsProvider implements SmsProvider {
  readonly name = "console";

  async send(to: string, message: string): Promise<void> {
    console.info(`[sms:console] to=${to} message=${JSON.stringify(message)}`);
  }
}
