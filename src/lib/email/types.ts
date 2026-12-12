/** Email gateway abstraction. Real providers (SMTP, SES, Resend …) implement this. */
export type EmailMessage = { to: string; subject: string; text: string };

export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<void>;
}
