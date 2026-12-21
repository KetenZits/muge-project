import { safeServerError } from "@/lib/security/api-guards";
import {
  buildVaultCookieOptions,
  ensureSupabaseApiEnabled,
  jsonNoStore,
  resolveServerVaultGateStatus,
} from "@/lib/security/server-vault";

export const dynamic = "force-dynamic";

export async function GET() {
  const disabled = ensureSupabaseApiEnabled();
  if (disabled) return disabled;

  try {
    const { status, shouldClearCookie } = await resolveServerVaultGateStatus({
      logDeniedAccess: true,
      route: "/api/ops/vault/status",
    });

    const res = jsonNoStore({
      success: true,
      data: status,
      meta: { timestamp: new Date().toISOString() },
    });

    if (shouldClearCookie) {
      res.cookies.set({
        ...buildVaultCookieOptions(0),
        value: "",
      });
    }

    return res;
  } catch (error) {
    return safeServerError(
      "VAULT_STATUS_ERROR",
      "Could not inspect server operations vault status.",
      error,
      500,
    );
  }
}
