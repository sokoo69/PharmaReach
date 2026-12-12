import type { EmailMessage, EmailProvider } from "./types";

/** Dev only: prints the message to the process console instead of sending it. */
export class ConsoleEmailProvider implements EmailProvider {
  readonly name = "console";

  async send({ to, subject, text }: EmailMessage): Promise<void> {
    console.info(`[email:console] to=${to} subject=${JSON.stringify(subject)}\n${text}`);
  }
}
