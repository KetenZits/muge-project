import crypto from "node:crypto";

export const OPS_VAULT_COOKIE_NAME = "mu_ops_vault";

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SALT_BYTES = 16;

const MIN_SCRYPT_N = 1024;
const MAX_SCRYPT_N = 65536;
const HEX_PATTERN = /^[0-9a-f]+$/i;

export type OpsStaffRole = "admin" | "personnel";

export interface VaultCookiePayload {
  userId: string;
  role: OpsStaffRole;
  /** Unix epoch milliseconds when this Operations Vault cookie expires. */
  exp: number;
  /**
   * Passcode generation token (`system_settings['console_security'].passwordUpdatedAt`).
   * Rotating the Operations Vault passcode immediately invalidates all cookies
   * carrying an older or missing `pwdVer`.
   */
  pwdVer?: string;
}

function isPowerOfTwo(n: number): boolean {
  return Number.isInteger(n) && n > 0 && (n & (n - 1)) === 0;
}

/**
 * Hash an Operations Vault passcode with a unique 16-byte random salt using
 * Node.js `crypto.scryptSync` (`N=16384, r=8, p=1, dkLen=64`).
 *
 * Output format: `scrypt$16384$8$1$<saltHex>$<derivedHex>`
 */
export function hashVaultPasscodeServer(plain: string): string {
  const saltHex = crypto.randomBytes(SALT_BYTES).toString("hex");
  const derivedHex = crypto
    .scryptSync(plain, saltHex, SCRYPT_KEYLEN, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
    })
    .toString("hex");

  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${saltHex}$${derivedHex}`;
}

/**
 * Constant-time verification of a plaintext passcode against a stored
 * `scrypt$N$r$p$saltHex$derivedHex` hash using `crypto.timingSafeEqual`.
 */
export function verifyVaultPasscodeServer(
  plain: string,
  storedHash: string,
): boolean {
  if (typeof plain !== "string" || typeof storedHash !== "string") {
    return false;
  }

  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") {
    return false;
  }

  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const saltHex = parts[4];
  const derivedHex = parts[5];

  if (
    !isPowerOfTwo(n) ||
    n < MIN_SCRYPT_N ||
    n > MAX_SCRYPT_N ||
    !Number.isInteger(r) ||
    r < 1 ||
    r > 16 ||
    !Number.isInteger(p) ||
    p < 1 ||
    p > 8 ||
    saltHex.length < 16 ||
    saltHex.length % 2 !== 0 ||
    derivedHex.length < 32 ||
    derivedHex.length % 2 !== 0 ||
    !HEX_PATTERN.test(saltHex) ||
    !HEX_PATTERN.test(derivedHex)
  ) {
    return false;
  }

  try {
    const expected = Buffer.from(derivedHex, "hex");
    const actual = crypto.scryptSync(plain, saltHex, expected.length, {
      N: n,
      r,
      p,
    });
    if (actual.length !== expected.length) {
      return false;
    }
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

/**
 * Sign a vault session payload into `<base64urlPayload>.<base64urlHmacSha256>`.
 */
export function signVaultCookie(
  payload: VaultCookiePayload,
  secret: string,
): string {
  if (!secret || secret.trim().length === 0) {
    throw new Error("Vault cookie signing secret must be non-empty.");
  }

  const encodedPayload = Buffer.from(
    JSON.stringify({
      userId: payload.userId,
      role: payload.role,
      exp: payload.exp,
      ...(payload.pwdVer ? { pwdVer: payload.pwdVer } : {}),
    }),
    "utf8",
  ).toString("base64url");

  const signature = crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");

  return `${encodedPayload}.${signature}`;
}

/**
 * Verify an HMAC-SHA256 signed vault cookie using constant-time comparison
 * and enforce `nowMs < payload.exp`. Returns `null` on any tamper, secret mismatch,
 * malformed structure, or expiration.
 */
export function verifyVaultCookie(
  cookieValue: string | undefined,
  secret: string,
  nowMs = Date.now(),
): VaultCookiePayload | null {
  if (!cookieValue || !secret || secret.trim().length === 0) {
    return null;
  }

  const parts = cookieValue.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return null;
  }

  const [encodedPayload, providedSig] = parts;

  try {
    const expectedSigBuf = crypto
      .createHmac("sha256", secret)
      .update(encodedPayload)
      .digest();
    const providedSigBuf = Buffer.from(providedSig, "base64url");

    if (providedSigBuf.length !== expectedSigBuf.length) {
      return null;
    }
    if (!crypto.timingSafeEqual(providedSigBuf, expectedSigBuf)) {
      return null;
    }

    const decoded = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    ) as Partial<VaultCookiePayload>;

    if (
      typeof decoded.userId !== "string" ||
      decoded.userId.length === 0 ||
      (decoded.role !== "admin" && decoded.role !== "personnel") ||
      typeof decoded.exp !== "number" ||
      !Number.isFinite(decoded.exp) ||
      (decoded.pwdVer !== undefined &&
        (typeof decoded.pwdVer !== "string" || decoded.pwdVer.length === 0))
    ) {
      return null;
    }

    if (nowMs >= decoded.exp) {
      return null;
    }

    return {
      userId: decoded.userId,
      role: decoded.role,
      exp: decoded.exp,
      ...(decoded.pwdVer ? { pwdVer: decoded.pwdVer } : {}),
    };
  } catch {
    return null;
  }
}
