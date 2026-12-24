import apiClient from "../utils/client";
import apiConstants from "../utils/apiConstants";
import { toAppApiError, isEmptyListResponse } from "../utils/apiError";
import { getData } from "../utils/storeData";
import {
  fetchProjectFiles,
} from "./projectService";
import { resolveSelectedMailPhotoIds } from "../utils/projectPhotoSelection";

/**
 * Match ERP-PORTAAL-PROJECTS-EXPO:
 * - POST project-form/get_project_form + get_project_form_submission
 * - Open: `${web_view_url}/${formId}/${projectId}` (+ `/${submissionId}` for edit)
 *
 * Auth via apiClient (same as tickets/events) so token/relaties always attach.
 */

export type ProjectFormType = {
  id: string | number;
  name: string;
  web_view_url?: string;
  enable_disable?: number | string | boolean;
  /** Full API row — same as PROJECTS FormsListData item */
  raw?: Record<string, any>;
};

export type ProjectFormDocument = {
  id?: string | number;
  shared_link?: string;
  project_form_id?: string | number;
};

/** DC / form answer details — keep full raw; UI picks known fields. */
export type ProjectFormDetails = {
  title?: string;
  project_date?: string;
  project_time?: string;
  employee_name?: string;
  employee_email?: string;
  project_link?: string;
  clutch_link?: string;
  coupling_covers?: string;
  installed_instruction?: string;
  pdf_path?: string;
  inpsection_type?: string;
  inpsection_space?: string;
  inspection_description?: string;
  [key: string]: unknown;
};

export type ProjectFormSubmission = {
  id: string | number;
  form_id?: string | number;
  form_name?: string;
  /** Top-level title fallback when details.title missing */
  title?: string;
  date?: string;
  details?: ProjectFormDetails;
  photo_link_images?: ProjectFormDocument[];
  photo_painted_images?: ProjectFormDocument[];
  pdf_path?: string;
  pdf_url?: string;
  raw?: Record<string, any>;
};

/** Detail rows to show (skip pdf_path / empty / internal keys). */
export const PROJECT_FORM_DETAIL_FIELDS = [
  "title",
  "project_date",
  "project_time",
  "employee_name",
  "employee_email",
  "project_link",
  "clutch_link",
  "coupling_covers",
  "installed_instruction",
] as const;

export type ProjectFormDetailField = (typeof PROJECT_FORM_DETAIL_FIELDS)[number];

/** Avoid expo-router mangling long form URLs — stash before navigate. */
let pendingFormWebUrl: string | null = null;

export function setPendingFormWebUrl(url: string) {
  pendingFormWebUrl = url;
}

export function takePendingFormWebUrl() {
  const next = pendingFormWebUrl;
  pendingFormWebUrl = null;
  return next;
}

function asRecord(raw: unknown): Record<string, any> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  return raw as Record<string, any>;
}

/** USERDATA may be `{ data: { user, relaties } }` or unwrapped `{ user, relaties }`. */
async function getSessionUser() {
  const stored = await getData("USERDATA");
  const root = asRecord(stored);
  if (!root) return { user: null as Record<string, any> | null, relaties: null as Record<string, any> | null };
  const nested = asRecord(root.data);
  if (nested?.user || nested?.relaties) {
    return {
      user: asRecord(nested.user),
      relaties: asRecord(nested.relaties),
    };
  }
  return {
    user: asRecord(root.user),
    relaties: asRecord(root.relaties),
  };
}

async function getAuthPayload(projectId: string | number) {
  const { user, relaties } = await getSessionUser();
  // PROJECTS always sends these keys (null → "").
  return {
    token: String(user?.verify_token ?? ""),
    role: String(user?.role ?? ""),
    user_id: String(user?.id ?? ""),
    relaties_id: String(relaties?.id ?? ""),
    project_id: String(projectId ?? ""),
  };
}

function extractList(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const root = asRecord(payload);
  if (!root) return [];
  if (Array.isArray(root.forms)) return root.forms;
  if (Array.isArray(root.data)) return root.data;
  if (Array.isArray(root.list)) return root.list;
  if (Array.isArray(root.items)) return root.items;
  if (Array.isArray(root.project_forms)) return root.project_forms;
  return [];
}

function pickUrlCandidate(value: unknown): string {
  const raw = String(value ?? "").trim();
  return raw;
}

/** Prefer PROJECTS field, then common aliases / nested. */
function pickWebViewUrl(item: Record<string, any>, shared?: string): string {
  const candidates = [
    item.web_view_url,
    item.webview_url,
    item.webViewUrl,
    item.form_url,
    item.form_web_url,
    item.url,
    item.link,
    item.web_url,
    shared,
  ];
  for (const value of candidates) {
    const raw = pickUrlCandidate(value);
    if (raw) return raw;
  }
  for (const key of ["form", "details", "config", "settings", "meta"]) {
    const nested = asRecord(item[key]);
    if (!nested) continue;
    for (const value of [
      nested.web_view_url,
      nested.webview_url,
      nested.form_url,
      nested.url,
    ]) {
      const raw = pickUrlCandidate(value);
      if (raw) return raw;
    }
  }
  return "";
}

function normalizeWebViewBase(raw?: string) {
  const value = String(raw || "").trim();
  if (!value || /\s/.test(value)) return "";
  if (/^https?:\/\//i.test(value)) return value.replace(/\/+$/, "");
  if (value.startsWith("//")) return `https:${value}`.replace(/\/+$/, "");
  if (value.startsWith("/")) {
    return `https://app.erpportaal.nl${value}`.replace(/\/+$/, "");
  }
  // host/path without scheme (e.g. app.erpportaal.nl/forms)
  if (/^[a-z0-9.-]+\.[a-z]{2,}\//i.test(value) || /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(value)) {
    return `https://${value}`.replace(/\/+$/, "");
  }
  // relative app path
  if (value.includes("/")) {
    return `https://app.erpportaal.nl/${value.replace(/^\/+/, "")}`.replace(/\/+$/, "");
  }
  return "";
}

function extractSharedWebViewUrl(payload: unknown): string {
  const root = asRecord(payload);
  if (!root) return "";
  return (
    pickWebViewUrl(root) ||
    (asRecord(root.data) ? pickWebViewUrl(asRecord(root.data)!) : "") ||
    (asRecord(root.meta) ? pickWebViewUrl(asRecord(root.meta)!) : "") ||
    ""
  );
}

/** Same gate as PROJECTS new app: Number(enable_disable) === 1 */
export function isFormTypeEnabled(item: ProjectFormType) {
  return Number(item.enable_disable) === 1;
}

/**
 * Client display names for create buttons (API may still send short codes).
 * e.g. DC → Spanningsrail
 */
const FORM_TYPE_DISPLAY_NAMES: Record<string, string> = {
  dc: "Spanningsrail",
};

export function getFormTypeDisplayName(form: ProjectFormType | { name?: string }) {
  const raw = String(form?.name ?? "").trim();
  if (!raw) return "";
  const mapped = FORM_TYPE_DISPLAY_NAMES[raw.toLowerCase()];
  return mapped || raw;
}

function normalizeFormType(
  raw: unknown,
  sharedWebViewUrl?: string
): ProjectFormType | null {
  const item = asRecord(raw);
  if (!item || item.id == null || item.id === "") return null;
  const name = String(item.name || item.form_name || item.title || "").trim();
  if (!name) return null;
  const web = normalizeWebViewBase(pickWebViewUrl(item, sharedWebViewUrl));
  return {
    id: item.id,
    name,
    web_view_url: web || undefined,
    enable_disable: item.enable_disable,
    raw: item,
  };
}

function normalizeSubmission(raw: unknown): ProjectFormSubmission | null {
  const item = asRecord(raw);
  if (!item || item.id == null || item.id === "") return null;
  const detailsRaw = asRecord(item.details);
  const details: ProjectFormDetails | undefined = detailsRaw
    ? { ...detailsRaw }
    : undefined;
  if (details) {
    for (const key of Object.keys(details)) {
      const value = details[key];
      if (value != null && typeof value !== "object") {
        details[key] = String(value);
      }
    }
  }
  return {
    id: item.id,
    form_id: item.form_id,
    form_name: item.form_name != null ? String(item.form_name) : undefined,
    title: item.title != null ? String(item.title) : undefined,
    date: item.date != null ? String(item.date) : undefined,
    details,
    photo_link_images: Array.isArray(item.photo_link_images) ? item.photo_link_images : [],
    photo_painted_images: Array.isArray(item.photo_painted_images)
      ? item.photo_painted_images
      : [],
    pdf_path: item.pdf_path != null ? String(item.pdf_path) : undefined,
    pdf_url: item.pdf_url != null ? String(item.pdf_url) : undefined,
    raw: item,
  };
}

/** List name: details.title → title → form_name */
export function getSubmissionDisplayTitle(item: ProjectFormSubmission) {
  const fromDetails = String(item.details?.title ?? "").trim();
  if (fromDetails) return fromDetails;
  const fromTitle = String(item.title ?? "").trim();
  if (fromTitle) return fromTitle;
  const fromName = String(item.form_name ?? "").trim();
  if (fromName) return fromName;
  return "";
}

/** PDF: prefer details.pdf_path (https), then top-level pdf fields. */
export function getSubmissionPdfUrl(item: ProjectFormSubmission) {
  const candidates = [
    item.details?.pdf_path,
    item.pdf_path,
    item.pdf_url,
    item.raw?.details?.pdf_path,
    item.raw?.pdf_path,
    item.raw?.pdf_url,
  ];
  for (const value of candidates) {
    const raw = String(value ?? "").trim();
    if (raw && /^https?:\/\//i.test(raw)) return raw;
  }
  return "";
}

/** Detail rows from details — skip empty / internal keys. */
export function getSubmissionDetailRows(item: ProjectFormSubmission) {
  const details = item.details || {};
  const rows: Array<{ key: ProjectFormDetailField; value: string }> = [];
  for (const key of PROJECT_FORM_DETAIL_FIELDS) {
    const value = String(details[key] ?? "").trim();
    if (!value) continue;
    rows.push({ key, value });
  }
  return rows;
}

/** PROJECTS create: `${web_view_url}/${formId}/${projectId}` */
export function buildProjectFormCreateUrl(
  form: ProjectFormType,
  projectId: string | number
) {
  const base = normalizeWebViewBase(
    form.web_view_url ||
      pickWebViewUrl(form.raw || {}) ||
      String(form.raw?.web_view_url || "")
  );
  if (!base) return null;
  return `${base}/${form.id}/${projectId}`;
}

/** PROJECTS edit: `${web_view_url}/${form_id}/${projectId}/${submissionId}` */
export function buildProjectFormEditUrl(
  form: ProjectFormType,
  projectId: string | number,
  submission: ProjectFormSubmission
) {
  const base = normalizeWebViewBase(
    form.web_view_url ||
      pickWebViewUrl(form.raw || {}) ||
      String(form.raw?.web_view_url || "")
  );
  if (!base) return null;
  const formId = submission.form_id ?? form.id;
  return `${base}/${formId}/${projectId}/${submission.id}`;
}

function unwrapApiBody(responseData: unknown): {
  status?: boolean;
  data?: unknown;
  message?: string;
} {
  const root = asRecord(responseData);
  if (!root) return {};
  return root as { status?: boolean; data?: unknown; message?: string };
}

/** PROJECTS client posts multipart FormData (null → ""). */
function toProjectFormData(
  fields: Record<string, string>,
  listFields?: Record<string, Array<string | number>>
) {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    form.append(key, value == null ? "" : String(value));
  });
  if (listFields) {
    Object.entries(listFields).forEach(([key, values]) => {
      values.forEach((value) => {
        form.append(key, String(value));
      });
    });
  }
  return form;
}

async function postProjectFormApi(endpoint: string, projectId: string | number) {
  const auth = await getAuthPayload(projectId);
  const axiosRes = await apiClient.post(endpoint, toProjectFormData(auth));
  return unwrapApiBody(axiosRes.data);
}

export async function fetchProjectFormTypes(projectId: string | number) {
  const response = await postProjectFormApi(apiConstants.projectFormList, projectId);

  if (!response?.status) {
    if (isEmptyListResponse(response)) return [];
    throw toAppApiError(response);
  }

  const shared = extractSharedWebViewUrl(response.data) || extractSharedWebViewUrl(response);
  const list = (Array.isArray(response.data) ? response.data : extractList(response.data))
    .map((row) => normalizeFormType(row, shared))
    .filter((item): item is ProjectFormType => Boolean(item));

  console.log(
    "[project-form] types",
    list.map((item) => ({
      id: item.id,
      name: item.name,
      enable_disable: item.enable_disable,
      web_view_url: item.web_view_url,
      keys: item.raw ? Object.keys(item.raw) : [],
    }))
  );

  return list;
}

export async function fetchProjectFormSubmissions(projectId: string | number) {
  const response = await postProjectFormApi(
    apiConstants.projectFormSubmissions,
    projectId
  );

  if (!response?.status) {
    if (isEmptyListResponse(response)) return [];
    throw toAppApiError(response);
  }

  const root = asRecord(response.data);
  const list = Array.isArray(root?.forms)
    ? root!.forms
    : Array.isArray(response.data)
      ? response.data
      : extractList(response.data);

  return list
    .map(normalizeSubmission)
    .filter((item): item is ProjectFormSubmission => Boolean(item));
}

/**
 * Direct send — POST project-form/send-mail + project_form_id.
 * Client: only attach photos from Foto's folders with Mail switch ON.
 */
export async function sendProjectFormMail(
  projectId: string | number,
  submissionId: string | number
) {
  const auth = await getAuthPayload(projectId);
  // Fresh files so latest folder & image-level selections apply.
  const files = await fetchProjectFiles(projectId);
  const photoIds = await resolveSelectedMailPhotoIds(projectId, files);

  const axiosRes = await apiClient.post(
    apiConstants.projectFormSendMail,
    toProjectFormData(
      {
        ...auth,
        project_id: String(projectId ?? ""),
        project_form_id: String(submissionId ?? ""),
      },
      photoIds.length ? { "document_ids[]": photoIds } : undefined
    )
  );
  const response = unwrapApiBody(axiosRes.data);
  if (!response?.status) {
    throw toAppApiError(response);
  }
  return response;
}

export function describeMissingFormUrl(form: ProjectFormType) {
  const keys = form.raw ? Object.keys(form.raw).join(",") : "";
  return `Form URL missing (${form.name}). keys=${keys}`;
}

/** Resolve create URL; refetch once if template URL missing. */
export async function resolveProjectFormCreateUrl(
  form: ProjectFormType,
  projectId: string | number
) {
  let url = buildProjectFormCreateUrl(form, projectId);
  if (url && /^https?:\/\//i.test(url)) return url;

  const fresh = await fetchProjectFormTypes(projectId);
  const match =
    fresh.find((row) => String(row.id) === String(form.id)) || form;
  url = buildProjectFormCreateUrl(match, projectId);
  if (url && /^https?:\/\//i.test(url)) return url;
  return null;
}

/** Resolve edit URL; refetch types once if needed. */
export async function resolveProjectFormEditUrl(
  formTypes: ProjectFormType[],
  projectId: string | number,
  submission: ProjectFormSubmission
) {
  const findForm = (list: ProjectFormType[]) =>
    list.find((row) => String(row.id) === String(submission.form_id)) ||
    list.find((row) => String(row.id) === String(submission.raw?.form_id));

  let form = findForm(formTypes);
  let url = form ? buildProjectFormEditUrl(form, projectId, submission) : null;
  if (url && /^https?:\/\//i.test(url)) return url;

  const fresh = await fetchProjectFormTypes(projectId);
  form = findForm(fresh);
  url = form ? buildProjectFormEditUrl(form, projectId, submission) : null;
  if (url && /^https?:\/\//i.test(url)) return url;
  return null;
}
