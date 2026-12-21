import { enforceSameOrigin } from "@/lib/security/api-guards";
import {
  buildVaultCookieOptions,
  ensureSupabaseApiEnabled,
  jsonNoStore,
  resolveAuthenticatedServerIdentity,
  writeServerAuditLog,
} from "@/lib/security/server-vault";

export async function POST(request: Request) {
  const disabled = ensureSupabaseApiEnabled();
  if (disabled) return disabled;

  const csrfError = enforceSameOrigin(request);
  if (csrfError) return csrfError;

  try {
    const identity = await resolveAuthenticatedServerIdentity();
    if (
      identity &&
      (identity.role === "admin" || identity.role === "personnel")
    ) {
      await writeServerAuditLog({
        category: "admin",
        action: "admin.gate.lock",
        severity: "info",
        actorId: identity.id,
        actorName: identity.displayName,
        actorFaculty: identity.faculty,
        targetType: "system",
        targetId: "console_vault",
        targetLabel: "Operations Console locked",
        route: "/api/ops/vault/lock",
      });
    }
  } catch {
    // Always proceed to clear the vault cookie even if session lookup fails
  }

  const res = jsonNoStore({
    success: true,
    data: { locked: true as const },
    meta: { timestamp: new Date().toISOString() },
  });
  res.cookies.set({
    ...buildVaultCookieOptions(0),
    value: "",
  });
  return res;
}
