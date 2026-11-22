import { randomInt } from "node:crypto";
import { hmac, safeEqual } from "@/lib/crypto";
import { unscopedDb } from "@/lib/db";
import { consume } from "@/lib/rate-limit";
import { getRedis } from "@/lib/redis";
import { getSmsProvider } from "@/lib/sms";

export const OTP_TTL_SEC = 5 * 60;
const MAX_VERIFY_ATTEMPTS = 5;
const WINDOW_SEC = 15 * 60;

const otpKey = (phone: string) => `otp:login:${phone}`;
const attemptsKey = (phone: string) => `otp:login:${phone}:attempts`;
const hashOtp = (phone: string, code: string) => hmac(`otp:${phone}:${code}`);

/**
 * Sends a login code if the phone belongs to an active user. Always reports "sent" otherwise,
 * so the response does not reveal which numbers are registered.
 */
export async function requestLoginOtp(
  phone: string,
  ip: string,
  message: (code: string) => string,
): Promise<"sent" | "rate_limited"> {
  const [byPhone, byIp] = await Promise.all([
    consume(`otp:send:phone:${phone}`, 3, WINDOW_SEC),
    consume(`otp:send:ip:${ip}`, 10, WINDOW_SEC),
  ]);
  if (!byPhone.allowed || !byIp.allowed) return "rate_limited";

  const user = await unscopedDb.user.findUnique({
    where: { phone },
    select: { status: true, deletedAt: true },
  });
  if (!user || user.status !== "ACTIVE" || user.deletedAt) return "sent";

  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  await getRedis()
    .multi()
    .set(otpKey(phone), hashOtp(phone, code), "EX", OTP_TTL_SEC)
    .del(attemptsKey(phone))
    .exec();
  await getSmsProvider().send(phone, message(code));
  return "sent";
}

/** One-time: the code is deleted on success and after MAX_VERIFY_ATTEMPTS wrong tries. */
export async function verifyLoginOtp(
  phone: string,
  code: string,
): Promise<"ok" | "invalid" | "locked"> {
  const redis = getRedis();
  const stored = await redis.get(otpKey(phone));
  if (!stored) return "invalid";

  const attempts = await redis.incr(attemptsKey(phone));
  if (attempts === 1) await redis.expire(attemptsKey(phone), OTP_TTL_SEC);
  if (attempts > MAX_VERIFY_ATTEMPTS) {
    await redis.del(otpKey(phone), attemptsKey(phone));
    return "locked";
  }
  if (!safeEqual(stored, hashOtp(phone, code))) return "invalid";

  await redis.del(otpKey(phone), attemptsKey(phone));
  return "ok";
}
