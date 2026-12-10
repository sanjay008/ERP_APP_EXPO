/**
 * Deep, filterable login/session traces.
 * Metro: search logs for `[AUTH]`
 */

type AuthLogMeta = Record<string, unknown>;

function safeMeta(meta?: AuthLogMeta) {
  if (!meta) return undefined;
  const out: AuthLogMeta = {};
  for (const [key, value] of Object.entries(meta)) {
    if (key.toLowerCase().includes("token") || key.toLowerCase().includes("password")) {
      const raw = value == null ? "" : String(value);
      out[key] = raw ? `set(len=${raw.length})` : "empty";
      continue;
    }
    out[key] = value;
  }
  return out;
}

export function authLog(step: string, meta?: AuthLogMeta) {
  const payload = safeMeta(meta);
  if (payload) {
    console.log(`[AUTH] ${step}`, payload);
  } else {
    console.log(`[AUTH] ${step}`);
  }
}

export function summarizeUserPayload(response: unknown) {
  const root = (response && typeof response === "object" ? response : {}) as Record<
    string,
    unknown
  >;
  const data =
    root.data && typeof root.data === "object"
      ? (root.data as Record<string, unknown>)
      : root;
  const nestedUser =
    data.user && typeof data.user === "object"
      ? (data.user as Record<string, unknown>)
      : null;
  const flatUser =
    !nestedUser && data.id != null && data.verify_token
      ? data
      : null;
  const user = nestedUser || flatUser;
  const relaties =
    data.relaties && typeof data.relaties === "object"
      ? (data.relaties as Record<string, unknown>)
      : null;

  return {
    responseHasStatus: "status" in root ? root.status : undefined,
    responseMessage: typeof root.message === "string" ? root.message : undefined,
    hasDataWrapper: Boolean(root.data && typeof root.data === "object"),
    hasUser: Boolean(nestedUser),
    hasFlatUser: Boolean(flatUser),
    hasRelaties: Boolean(relaties),
    userId: user?.id ?? null,
    role: user?.role ?? null,
    email: user?.email ?? null,
    hasVerifyToken: Boolean(user?.verify_token),
    profile_image: user?.profile_image == null ? null : "set",
    email_adres: relaties?.email_adres == null ? null : "set",
    google_maps: relaties?.google_maps == null ? null : "set",
    relatiesId: relaties?.id ?? null,
    looksLikeOtpChallenge: Boolean(
      typeof root.message === "string" &&
        root.message.toLowerCase().includes("otp") &&
        flatUser
    ),
  };
}
