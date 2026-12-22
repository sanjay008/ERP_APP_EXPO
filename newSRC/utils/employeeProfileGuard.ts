/**
 * Onboarding Phase 1:
 * Employees (`role === "medewerker"`) must complete 4 mandatory profile fields
 * (Name, Email, WhatsApp number, Address) before leaving My Profile.
 */

export type MandatoryEmployeeField = "name" | "email" | "whatsapp" | "address";

export const MANDATORY_EMPLOYEE_FIELDS: MandatoryEmployeeField[] = [
  "name",
  "email",
  "whatsapp",
  "address",
];

export const MANDATORY_FIELD_LABEL_KEYS: Record<MandatoryEmployeeField, string> = {
  name: "Naam",
  email: "E-mailadres",
  whatsapp: "WhatsApp-nummer",
  address: "Adres",
};

/**
 * Onboarding Phase 2:
 * Once Phase 1 is complete, employees (`role === "medewerker"`) are prompted
 * on app start to finish these optional-for-now relation fields (skippable).
 */
export type Phase2EmployeeField =
  | "birthDate"
  | "birthPlace"
  | "nationality"
  | "iban"
  | "marital"
  | "bsn";

export const PHASE2_FIELD_LABEL_KEYS: Record<Phase2EmployeeField, string> = {
  birthDate: "Geboortedatum",
  birthPlace: "Geboorteplaats",
  nationality: "Nationaliteit",
  iban: "IBAN",
  marital: "Burgerlijke staat",
  bsn: "Burgerservicenummer (BSN)",
};

type UserLike = {
  id?: string | number | null;
  role?: string | null;
  is_profile_complete?: number | string | boolean | null;
  is_document_complete?: number | string | boolean | null;
  is_extra_profile_complete?: number | string | boolean | null;
  profile_complete?: number | string | boolean | null;
};

type RelatiesLike = {
  display_name?: string | null;
  voornaam?: string | null;
  voorvoegsel?: string | null;
  achternaam?: string | null;
  email_adres?: string | null;
  mobiel?: string | number | null;
  google_maps?: string | null;
  birth_date?: string | null;
  birth_place?: string | null;
  nationality?: string | null;
  country_data?: { name?: string | null } | null;
  iban?: string | null;
  marital_status?: string | null;
  bsn_nr?: string | null;
  is_profile_complete?: number | string | boolean | null;
  is_document_complete?: number | string | boolean | null;
  profile_complete?: number | string | boolean | null;
};

function unwrapSession(raw: unknown): {
  root?: Record<string, unknown> | null;
  data?: Record<string, unknown> | null;
  user?: UserLike | null;
  relaties?: RelatiesLike | null;
} {
  if (!raw || typeof raw !== "object") return {};
  const record = raw as Record<string, unknown>;
  const nested =
    record.data && typeof record.data === "object"
      ? (record.data as Record<string, unknown>)
      : record;
  return {
    root: record,
    data: nested,
    user: (nested.user as UserLike | null | undefined) ?? null,
    relaties: (nested.relaties as RelatiesLike | null | undefined) ?? null,
  };
}

function parseFlag(candidates: unknown[]): boolean | null {
  for (const val of candidates) {
    if (val === 0 || val === "0" || val === false) return false;
    if (val === 1 || val === "1" || val === true) return true;
  }
  return null;
}

/**
 * Reads `is_profile_complete` (or fallback `profile_complete`) from `data.user` / response.
 * Returns `false` for 0/"0"/false, `true` for 1/"1"/true, or `null` if absent.
 */
export function getProfileCompleteFlag(raw: unknown): boolean | null {
  const { root, data, user, relaties } = unwrapSession(raw);
  return parseFlag([
    user?.is_profile_complete,
    data?.is_profile_complete,
    relaties?.is_profile_complete,
    root?.is_profile_complete,
    user?.profile_complete,
    data?.profile_complete,
    relaties?.profile_complete,
    root?.profile_complete,
  ]);
}

/**
 * Reads `is_document_complete` from `data.user` / response.
 * Returns `false` for 0/"0"/false, `true` for 1/"1"/true, or `null` if absent.
 */
export function getDocumentCompleteFlag(raw: unknown): boolean | null {
  const { root, data, user, relaties } = unwrapSession(raw);
  return parseFlag([
    user?.is_document_complete,
    data?.is_document_complete,
    relaties?.is_document_complete,
    root?.is_document_complete,
  ]);
}

export function needsDocumentCompletion(raw: unknown): boolean {
  return getDocumentCompleteFlag(raw) === false;
}

/**
 * Reads `is_extra_profile_complete` (Onboarding Phase 2) from `data.user` / response.
 * Returns `false` for 0/"0"/false, `true` for 1/"1"/true, or `null` if absent.
 */
export function getExtraProfileCompleteFlag(raw: unknown): boolean | null {
  const { root, data, user } = unwrapSession(raw);
  return parseFlag([
    user?.is_extra_profile_complete,
    data?.is_extra_profile_complete,
    root?.is_extra_profile_complete,
  ]);
}

export function isMedewerkerRole(role?: unknown): boolean {
  return String(role ?? "").trim().toLowerCase() === "medewerker";
}

export function hasMandatoryValue(value: unknown): boolean {
  if (value == null) return false;
  const trimmed = String(value).trim();
  return trimmed.length > 0 && trimmed !== "-";
}

/** Reject empty / placeholder values like NL default "06". */
export function hasMandatoryWhatsapp(value: unknown): boolean {
  if (!hasMandatoryValue(value)) return false;
  const digits = String(value).replace(/\D/g, "");
  return digits.length >= 6;
}

export function getMissingMedewerkerFields(raw: unknown): MandatoryEmployeeField[] {
  const { user, relaties } = unwrapSession(raw);
  if (!isMedewerkerRole(user?.role)) {
    return [];
  }

  const missing: MandatoryEmployeeField[] = [];
  const fullName = [relaties?.voornaam, relaties?.voorvoegsel, relaties?.achternaam]
    .filter((part) => hasMandatoryValue(part))
    .join(" ");

  if (!hasMandatoryValue(relaties?.display_name) && !hasMandatoryValue(fullName)) {
    missing.push("name");
  }
  if (!hasMandatoryValue(relaties?.email_adres)) {
    missing.push("email");
  }
  if (!hasMandatoryWhatsapp(relaties?.mobiel)) {
    missing.push("whatsapp");
  }
  if (!hasMandatoryValue(relaties?.google_maps)) {
    missing.push("address");
  }

  return missing;
}

export function needsMedewerkerProfileCompletion(raw: unknown): boolean {
  const profileComplete = getProfileCompleteFlag(raw);
  if (profileComplete === false) return true;
  if (profileComplete === true) return false;
  return getMissingMedewerkerFields(raw).length > 0;
}

export function getMissingMedewerkerPhase2Fields(raw: unknown): Phase2EmployeeField[] {
  const { user, relaties } = unwrapSession(raw);
  if (!isMedewerkerRole(user?.role)) {
    return [];
  }

  const missing: Phase2EmployeeField[] = [];
  if (!hasMandatoryValue(relaties?.birth_date)) {
    missing.push("birthDate");
  }
  if (!hasMandatoryValue(relaties?.birth_place)) {
    missing.push("birthPlace");
  }
  if (
    !hasMandatoryValue(relaties?.country_data?.name) &&
    !hasMandatoryValue(relaties?.nationality)
  ) {
    missing.push("nationality");
  }
  if (!hasMandatoryValue(relaties?.iban)) {
    missing.push("iban");
  }
  if (!hasMandatoryValue(relaties?.marital_status)) {
    missing.push("marital");
  }
  if (!hasMandatoryValue(relaties?.bsn_nr)) {
    missing.push("bsn");
  }

  return missing;
}

const skippedPhase2Users = new Set<string>();
const skippedDocsUsers = new Set<string>();

function getSessionUserId(raw: unknown): string {
  const { user } = unwrapSession(raw);
  return String(user?.id ?? "default");
}

export function isPhase2SkippedThisLaunch(raw: unknown): boolean {
  return skippedPhase2Users.has(getSessionUserId(raw));
}

export function markPhase2SkippedThisLaunch(userId: string) {
  skippedPhase2Users.add(userId);
}

export function resetPhase2PromptForSession() {
  skippedPhase2Users.clear();
}

export function isDocsPromptSkippedThisLaunch(raw: unknown): boolean {
  return skippedDocsUsers.has(getSessionUserId(raw));
}

export function markDocsPromptSkippedThisLaunch(userId: string) {
  skippedDocsUsers.add(userId);
}

export function resetDocsPromptForSession() {
  skippedDocsUsers.clear();
}

export function needsDocumentPrompt(raw: unknown): boolean {
  if (needsMedewerkerProfileCompletion(raw)) {
    return false;
  }
  if (isDocsPromptSkippedThisLaunch(raw)) {
    return false;
  }
  return needsDocumentCompletion(raw);
}

export function needsMedewerkerPhase2Prompt(raw: unknown): boolean {
  if (needsMedewerkerProfileCompletion(raw)) {
    return false;
  }
  if (isPhase2SkippedThisLaunch(raw)) {
    return false;
  }
  const extraFlag = getExtraProfileCompleteFlag(raw);
  if (extraFlag === false) return true;
  if (extraFlag === true) return false;
  return getMissingMedewerkerPhase2Fields(raw).length > 0;
}
