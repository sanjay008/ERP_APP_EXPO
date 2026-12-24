import { router } from "expo-router";
import { clearAllData, getData, storeData } from "./storeData";
import { readLogoutPreserveBundle, writeLogoutPreserveBundle } from "./multiAccountSession";
import { authLog, summarizeUserPayload } from "./authDebug";
import {
  getMissingMedewerkerFields,
  isMedewerkerRole,
  needsDocumentCompletion,
  needsMedewerkerPhase2Prompt,
  needsMedewerkerProfileCompletion,
} from "./employeeProfileGuard";

export type AuthRedirect =
  | "/(app)/(tabs)/menu"
  | "/(app)/profile"
  | "/(app)/documents"
  | "/registration"
  | "/registration/company"
  | "/registration/profile"
  | "/onboarding";

type StoredUserData = {
  user?: { role?: string | null; profile_image?: string | null; verify_token?: string };
  relaties?: {
    display_name?: string | null;
    voornaam?: string | null;
    voorvoegsel?: string | null;
    achternaam?: string | null;
    mobiel?: string | number | null;
    google_maps?: string | null;
    email_adres?: string | null;
  };
};

export function isTokenExpiredMessage(message?: unknown): boolean {
  if (typeof message !== "string") return false;
  const normalized = message.toLowerCase();
  return normalized.includes("token expired") || normalized.includes("expired token");
}

export function isProfileIncomplete(data?: StoredUserData | null): boolean {
  if (!data?.user || !data?.relaties) {
    return false;
  }

  // Medewerker onboarding phase 1 is handled inside My Profile (/(app)/profile).
  if (isMedewerkerRole(data.user.role)) {
    return false;
  }

  return (
    data.relaties.google_maps == null ||
    data.relaties.email_adres == null ||
    data.user.profile_image == null
  );
}

export async function getStoredUserData(): Promise<StoredUserData | null> {
  const userData = await getData("USERDATA");
  return userData?.data ?? null;
}

export async function hasUserSession(): Promise<boolean> {
  const data = await getStoredUserData();
  return Boolean(data?.user && data?.relaties);
}

export async function isLoggedIn(): Promise<boolean> {
  const raw = await getData("USERDATA");
  const data = raw?.data ?? null;
  const auth = await getData("AUTH");
  const login = await getData("LOGIN");
  const hasUser = Boolean(data?.user);
  const hasRelaties = Boolean(data?.relaties);
  const incomplete = hasUser && hasRelaties ? isProfileIncomplete(data) : false;
  const flagsOk = Boolean(auth || login);
  const result = hasUser && hasRelaties && !incomplete && flagsOk;

  authLog("isLoggedIn", {
    hasRawUserData: Boolean(raw),
    hasDataWrapper: Boolean(raw?.data),
    hasUser,
    hasRelaties,
    incomplete,
    AUTH: Boolean(auth),
    LOGIN: Boolean(login),
    result,
    summary: summarizeUserPayload(raw),
  });

  return result;
}

/** Clear login session but keep onboarding prefs and saved accounts. */
export async function logoutAndPreservePreferences(): Promise<void> {
  authLog("logoutAndPreservePreferences");
  const preserve = await readLogoutPreserveBundle();

  await clearAllData();
  await writeLogoutPreserveBundle(preserve);
  await storeData("SELECT", true);
}

/** Clear login session on token expiry; keeps SELECT so user returns to company login. */
export async function clearAuthSession(): Promise<void> {
  authLog("clearAuthSession");
  await logoutAndPreservePreferences();
}

let onAutoLogoutHandler: (() => void) | null = null;
let inFlightAutoLogout: Promise<void> | null = null;
let lastAutoLogoutAt = 0;

/** Register app-level cleanup (e.g. AppDataContext.clearAppData) to run on automatic logout. */
export function setOnAutoLogoutHandler(handler: (() => void) | null): void {
  onAutoLogoutHandler = handler;
}

/**
 * Automatically log out the user and redirect to company login when any API returns "Token Expired".
 * Single-flight guarded so concurrent failing requests only trigger logout once.
 */
export async function handleTokenExpiredLogout(): Promise<void> {
  if (inFlightAutoLogout) {
    return inFlightAutoLogout;
  }
  if (Date.now() - lastAutoLogoutAt < 3000) {
    return;
  }

  inFlightAutoLogout = (async () => {
    try {
      authLog("handleTokenExpiredLogout:start");
      lastAutoLogoutAt = Date.now();
      await clearAuthSession();
      onAutoLogoutHandler?.();
      try {
        router.replace("/registration/company");
      } catch (navError) {
        authLog("handleTokenExpiredLogout:nav_error", {
          error: navError instanceof Error ? navError.message : String(navError),
        });
      }
    } finally {
      inFlightAutoLogout = null;
    }
  })();

  return inFlightAutoLogout;
}

/** Verify stored token with server; clears session when expired. */
export async function validateSessionWithServer(): Promise<boolean> {
  authLog("validateSessionWithServer:start");
  if (!(await isLoggedIn())) {
    authLog("validateSessionWithServer:skip", { reason: "not_logged_in" });
    return false;
  }

  try {
    const { default: apiClient } = await import("./client");
    const { apiConstants } = await import("./apiConstants");
    const response = await apiClient.post(apiConstants.permission);
    const body = response?.data;
    const status = body?.status === true;
    const message = body?.message;

    authLog("validateSessionWithServer:permission", {
      status,
      message: typeof message === "string" ? message : undefined,
      tokenExpired: isTokenExpiredMessage(message),
    });

    if (isTokenExpiredMessage(body?.message)) {
      authLog("validateSessionWithServer:fail", { reason: "token_expired" });
      await clearAuthSession();
      return false;
    }

    authLog("validateSessionWithServer:done", { valid: status });
    return status;
  } catch (error) {
    // Keep local session on network errors.
    authLog("validateSessionWithServer:network_error_keep_session", {
      error: error instanceof Error ? error.message : String(error),
    });
    return true;
  }
}

let inFlightUserRefresh: Promise<StoredUserPayload | null> | null = null;
let lastUserRefreshAt = 0;

/**
 * Refresh stored USERDATA from `POST /api/get_user_data` so flags
 * (`is_profile_complete`, `is_document_complete`, `is_extra_profile_complete`)
 * and profile fields stay fresh in AsyncStorage.
 * Deduplicates back-to-back startup calls unless `force: true`.
 */
export async function refreshStoredUserData(overrides?: {
  token?: string | null;
  userId?: string | number | null;
  force?: boolean;
}): Promise<StoredUserPayload | null> {
  const force = Boolean(overrides?.force);

  if (!force && inFlightUserRefresh) {
    return inFlightUserRefresh;
  }

  if (!force && Date.now() - lastUserRefreshAt < 15000) {
    return getStoredUserData();
  }

  const run = async (): Promise<StoredUserPayload | null> => {
    const existing = await getStoredUserData();
    const token = overrides?.token || existing?.user?.verify_token;
    const userId = overrides?.userId ?? existing?.user?.id;

    if (!token || !userId) {
      return existing;
    }

    try {
      const { default: apiClient } = await import("./client");
      const { apiConstants } = await import("./apiConstants");
      console.log("[PROFILE API] get_user_data REQ:", {
        url: apiConstants.getUserData,
        body: { token, user_id: userId },
      });
      const response = await apiClient.post(apiConstants.getUserData, {
        token,
        user_id: userId,
      });
      const body = response?.data;
      console.log("[PROFILE API] get_user_data RES:", body);

      if (body?.status && body?.data?.user) {
        await storeData("USERDATA", body);
        lastUserRefreshAt = Date.now();
        authLog("refreshStoredUserData:updated", {
          summary: summarizeUserPayload(body),
        });
        return body.data as StoredUserPayload;
      }

      return existing;
    } catch (error) {
      authLog("refreshStoredUserData:error_keep_existing", {
        error: error instanceof Error ? error.message : String(error),
      });
      return existing;
    } finally {
      inFlightUserRefresh = null;
    }
  };

  inFlightUserRefresh = run();
  return inFlightUserRefresh;
}

/** Decide where to send the user on cold start (after splash). */
export async function resolveInitialRoute(options?: {
  refreshFromServer?: boolean;
}): Promise<AuthRedirect> {
  const shouldRefresh = options?.refreshFromServer !== false;
  authLog("resolveInitialRoute:start");
  const loggedIn = await isLoggedIn();

  if (loggedIn) {
    const sessionValid = await validateSessionWithServer();
    authLog("resolveInitialRoute:loggedIn_branch", { sessionValid });
    if (sessionValid) {
      const data = shouldRefresh
        ? (await refreshStoredUserData()) ?? (await getStoredUserData())
        : await getStoredUserData();
      if (needsMedewerkerProfileCompletion({ data })) {
        authLog("resolveInitialRoute:result", {
          route: "/(app)/profile",
          reason: "profile_not_complete",
          missingFields: getMissingMedewerkerFields({ data }),
        });
        return "/(app)/profile";
      }
      authLog("resolveInitialRoute:result", { route: "/(app)/(tabs)/menu" });
      return "/(app)/(tabs)/menu";
    }
  }

  const data = await getStoredUserData();
  const incomplete = Boolean(data?.user && data?.relaties && isProfileIncomplete(data));

  if (incomplete) {
    authLog("resolveInitialRoute:result", {
      route: "/registration/profile",
      reason: "profile_incomplete",
      summary: summarizeUserPayload({ data }),
    });
    return "/registration/profile";
  }

  // Not logged in → always show welcome after splash.
  // Next step (lang/country or company) is chosen from the welcome screen.
  authLog("resolveInitialRoute:result", {
    route: "/onboarding",
    reason: loggedIn ? "session_invalid_after_permission" : "not_logged_in",
    summary: summarizeUserPayload({ data }),
  });
  return "/onboarding";
}
