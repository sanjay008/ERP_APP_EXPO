import { clearAllData, getData, storeData } from "./storeData";
import { readLogoutPreserveBundle, writeLogoutPreserveBundle } from "./multiAccountSession";
import { authLog, summarizeUserPayload } from "./authDebug";

export type AuthRedirect =
  | "/(app)/(tabs)/menu"
  | "/registration"
  | "/registration/company"
  | "/registration/profile"
  | "/onboarding";

type StoredUserData = {
  user?: { profile_image?: string | null; verify_token?: string };
  relaties?: {
    google_maps?: string | null;
    email_adres?: string | null;
  };
};

export function isTokenExpiredMessage(message?: unknown): boolean {
  if (typeof message !== "string") return false;
  return message.toLowerCase().includes("token expired");
}

export function isProfileIncomplete(data?: StoredUserData | null): boolean {
  if (!data?.user || !data?.relaties) {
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

/** Decide where to send the user on cold start (after splash). */
export async function resolveInitialRoute(): Promise<AuthRedirect> {
  authLog("resolveInitialRoute:start");
  const loggedIn = await isLoggedIn();

  if (loggedIn) {
    const sessionValid = await validateSessionWithServer();
    authLog("resolveInitialRoute:loggedIn_branch", { sessionValid });
    if (sessionValid) {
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
