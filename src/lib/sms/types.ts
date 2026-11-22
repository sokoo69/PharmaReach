/** SMS gateway abstraction. Real providers (e.g. a Bangladeshi SMS gateway) implement this. */
export interface SmsProvider {
  readonly name: string;
  /** to: E.164 phone number, e.g. +8801712345678. */
  send(to: string, message: string): Promise<void>;
}
