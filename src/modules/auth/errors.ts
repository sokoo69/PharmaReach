import { CredentialsSignin } from "next-auth";

/** Thrown from authorize(); `code` reaches the login actions and the ?code= URL param. */
export class InvalidCredentials extends CredentialsSignin {
  code = "invalid";
}
export class RateLimited extends CredentialsSignin {
  code = "rate_limited";
}
export class AuthUnavailable extends CredentialsSignin {
  code = "unavailable";
}
/** First factor passed; the user must finish at /login/2fa. */
export class TwoFactorRequired extends CredentialsSignin {
  code = "2fa_required";
}
export class TwoFactorExpired extends CredentialsSignin {
  code = "2fa_expired";
}
