import {
  deleteImageBlob,
  getImageBlob,
  saveImageBlob,
} from "@/lib/db/media-store";
import {
  V7_SEED_VERSION,
  ensureSeeded,
  getV7DatabaseCounts,
  resetLocalDatabase,
  type V7DatabaseCounts,
} from "@/lib/seed/v7-seed";
import { services, type IServiceRegistry } from "@/services";
import { useAuthStore, type AuthState } from "@/stores/auth-store";

export interface MuConnectV7Bridge {
  seedVersion: string;
  services: IServiceRegistry;
  ensureSeeded: () => Promise<void>;
  resetLocalDatabase: () => Promise<void>;
  getDatabaseCounts: () => Promise<V7DatabaseCounts>;
  media: {
    saveImageBlob: typeof saveImageBlob;
    getImageBlob: typeof getImageBlob;
    deleteImageBlob: typeof deleteImageBlob;
  };
  getAuthState: () => AuthState;
}

declare global {
  interface Window {
    __MU_CONNECT_V7__?: MuConnectV7Bridge;
  }
}

/**
 * Exposes a typed client-only diagnostic bridge on `window.__MU_CONNECT_V7__`
 * for automated browser verification and local prototype inspection.
 */
export function registerV7WindowBridge(): void {
  if (typeof window === "undefined") return;
  window.__MU_CONNECT_V7__ = {
    seedVersion: V7_SEED_VERSION,
    services,
    ensureSeeded,
    resetLocalDatabase,
    getDatabaseCounts: getV7DatabaseCounts,
    media: {
      saveImageBlob,
      getImageBlob,
      deleteImageBlob,
    },
    getAuthState: () => useAuthStore.getState(),
  };
}
