import ApiService from "../utils/Apiservice";
import { apiConstants } from "../utils/apiConstants";
import {
  AppApiError,
  flattenFieldErrors,
  isEmptyListResponse,
  toAppApiError,
} from "../utils/apiError";
import { getData } from "../utils/storeData";

export type ProjectStatus = {
  id?: number | string;
  status_name?: string;
  color?: string;
};

export type ProjectItem = {
  id: number;
  project_name: string;
  project_image?: string;
  deadline?: string;
  project_status_data_api?: ProjectStatus;
};

export type ProjectLabel = {
  labels?: string;
  color_code?: string;
};

export type ProjectPerson = {
  id?: number | string;
  relatie_id?: number | string;
  display_name?: string;
  telefoon?: string;
  profile_img?: string;
};

export type ProjectCurrency = {
  id?: number | string;
  code?: string;
  symbol?: string;
  name?: string;
};

export type ProjectImageFile = {
  uri: string;
  type: string;
  name: string;
};

export type ProjectActivity = {
  working_schedule?: string;
  working_schedule_days?: string;
  activity_data?: {
    activity_name?: string;
    activity_category_data?: {
      activities_category_name?: string;
    };
  };
};

export type ProjectTask = {
  title?: string;
  deadline?: string;
  priority?: string;
  relatie_data?: { display_name?: string };
  task_status_data?: ProjectStatus;
};

export type ProjectTicket = {
  id?: number;
  project_name?: string;
  ticket_title?: string;
  ticketstatus?: ProjectStatus;
  action_relatie_data?: { display_name?: string };
  gmaps_working_address?: string;
};

export type QuickCreatePerson = {
  id: number | string;
  name: string;
};

export type QuickCreateCompany = {
  id: number | string;
  name: string;
  persons: QuickCreatePerson[];
};

export type QuickCreateFormData = {
  companies: QuickCreateCompany[];
};

export type QuickCreateSaveResult = {
  project_id?: number | string | null;
  order_id?: number | string | null;
};

export type ProjectRelationType = "owner" | "contact" | "member";

export type ProjectRelationRecord = {
  id: number | string;
  name: string;
};

export type QuickCreatePayload = {
  company_enabled: 0 | 1;
  company_id?: number | string;
  person_id?: number | string;
  project_name: string;
  create_order: 0 | 1;
  order_title?: string;
};

let refreshProjectsOnFocus = false;

export function requestProjectsRefresh() {
  refreshProjectsOnFocus = true;
}

export function consumeProjectsRefresh() {
  const next = refreshProjectsOnFocus;
  refreshProjectsOnFocus = false;
  return next;
}

export type ProjectDetail = {
  id?: number;
  project_name?: string;
  project_image?: string;
  deadline?: string;
  budject?: string | number | null;
  budject_currency?: string | number | null;
  budject_currency_data?: ProjectCurrency | null;
  gmaps_working_address?: string;
  project_status_data_api?: ProjectStatus;
  project_labels_data_api?: ProjectLabel[];
  relaties_owners?: ProjectPerson[];
  connected_relaties?: ProjectPerson[];
  relaties_members?: ProjectPerson[];
  project_activity?: ProjectActivity[];
  task_data?: ProjectTask[];
  ticket_data?: ProjectTicket[];
};

export function projectPersonId(person: ProjectPerson) {
  return person.relatie_id ?? person.id;
}

export function formatProjectBudget(
  amount?: string | number | null,
  currency?: ProjectCurrency | null
) {
  const value = amount == null ? "" : String(amount).trim();
  const symbol = String(currency?.symbol || currency?.code || "").trim();
  if (!value && !symbol) return "";
  if (!value) return symbol;
  if (!symbol) return value;
  return `${symbol} ${value}`;
}

async function getUserContext() {
  const userData = await getData("USERDATA");
  return {
    relaties_id: userData?.data?.relaties?.id,
    user_id: userData?.data?.user?.id,
    role: userData?.data?.user?.role,
  };
}

export async function fetchProjects() {
  const ctx = await getUserContext();
  return ApiService<ProjectItem[]>(apiConstants.getprojects, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
    },
  });
}

export async function fetchProjectStatuses() {
  const ctx = await getUserContext();
  return ApiService<ProjectStatus[]>(apiConstants.getstatus, {
    includeToken: true,
    customData: {
      slug: "project",
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
    },
  });
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function normalizePerson(raw: unknown): QuickCreatePerson | null {
  const item = asRecord(raw);
  if (!item) return null;
  const id = item.id ?? item.person_id;
  const name = String(item.name ?? item.display_name ?? item.person_name ?? "").trim();
  if (id == null || id === "") return null;
  return { id, name };
}

function normalizeCompany(raw: unknown): QuickCreateCompany | null {
  const item = asRecord(raw);
  if (!item) return null;
  const id = item.id ?? item.company_id;
  const name = String(item.name ?? item.company_name ?? "").trim();
  if (id == null || id === "") return null;
  const persons = Array.isArray(item.persons)
    ? item.persons.map(normalizePerson).filter((person): person is QuickCreatePerson => person != null)
    : [];
  return { id, name, persons };
}

function parseQuickCreateForm(raw: unknown): QuickCreateFormData {
  const root = asRecord(raw);
  const nested = asRecord(root?.data);
  const companiesRaw = Array.isArray(raw)
    ? raw
    : Array.isArray(root?.companies)
      ? root.companies
      : Array.isArray(nested?.companies)
        ? nested.companies
        : [];

  return {
    companies: companiesRaw
      .map(normalizeCompany)
      .filter((company): company is QuickCreateCompany => company != null),
  };
}

export async function fetchQuickCreateForm() {
  const ctx = await getUserContext();
  const response = await ApiService<unknown>(apiConstants.quickCreateProjectForm, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
    },
  });

  if (!response?.status) {
    throw toAppApiError(response);
  }

  return {
    ...response,
    data: parseQuickCreateForm(response.data),
  };
}

export async function saveQuickCreateProject(payload: QuickCreatePayload) {
  const ctx = await getUserContext();
  const response = await ApiService<QuickCreateSaveResult>(apiConstants.quickCreateProject, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
      ...payload,
    },
  });

  if (!response?.status) {
    throw toAppApiError(response);
  }

  return response;
}

function normalizeRelationRecord(raw: unknown): ProjectRelationRecord | null {
  const item = asRecord(raw);
  if (!item) return null;
  const id = item.id ?? item.relatie_id;
  const name = String(item.name ?? item.display_name ?? "").trim();
  if (id == null || id === "") return null;
  return { id, name };
}

function parseRelationRecords(raw: unknown): ProjectRelationRecord[] {
  const root = asRecord(raw);
  const nested = asRecord(root?.data);
  const recordsRaw = Array.isArray(root?.records)
    ? root.records
    : Array.isArray(nested?.records)
      ? nested.records
      : Array.isArray(raw)
        ? raw
        : [];

  return recordsRaw
    .map(normalizeRelationRecord)
    .filter((item): item is ProjectRelationRecord => item != null);
}

export async function fetchProjectRelationOptions(
  projectId: string | number,
  type: ProjectRelationType
) {
  const ctx = await getUserContext();
  const response = await ApiService<unknown>(apiConstants.projectRelationOptions, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
      project_id: projectId,
      type,
    },
  });

  if (!response?.status) {
    if (isEmptyListResponse(response)) return [];
    throw toAppApiError(response);
  }

  return parseRelationRecords(response.data);
}

export async function addProjectRelation(
  projectId: string | number,
  type: ProjectRelationType,
  relatieId: string | number
) {
  const ctx = await getUserContext();
  const response = await ApiService(apiConstants.projectAddRelation, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
      project_id: projectId,
      type,
      relatie_id: relatieId,
    },
  });

  if (!response?.status) {
    throw toAppApiError(response);
  }

  return response;
}

export async function updateProject(
  projectId: string | number,
  changes: {
    project_name?: string;
    budject?: string;
    budject_currency?: string;
    project_image?: ProjectImageFile;
  }
) {
  const ctx = await getUserContext();
  const response = await ApiService(apiConstants.projectUpdate, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
      project_id: projectId,
      ...changes,
    },
  });

  if (!response?.status) {
    throw toAppApiError(response);
  }

  return response;
}

export async function removeProjectRelation(
  projectId: string | number,
  type: ProjectRelationType,
  relatieId: string | number
) {
  const ctx = await getUserContext();
  const response = await ApiService(apiConstants.projectRemoveRelation, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
      project_id: projectId,
      type,
      relatie_id: relatieId,
    },
  });

  if (!response?.status) {
    throw toAppApiError(response);
  }

  return response;
}

export async function fetchProjectDetails(projectId: string | number) {
  const ctx = await getUserContext();
  return ApiService<ProjectDetail[]>(apiConstants.get_project_details, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      user_id: ctx.user_id,
      role: ctx.role,
      project_id: projectId,
    },
  });
}

export type ProjectFileItem = {
  id?: number | string;
  name?: string;
  folder_name?: string;
  title?: string;
  comment?: string;
  shared_link?: string;
  view_url?: string;
  file_path?: string;
  file_extension?: string;
  file_type?: string;
  /** Photo folder mail flag from projects/files (folders[]). */
  include_in_mail?: boolean;
};

export type ProjectFolderTemplate = {
  key: string;
  label: string;
  subfolders: string[];
};

export type ProjectFilesData = {
  folders: ProjectFileItem[];
  documents: ProjectFileItem[];
  photos: ProjectFileItem[];
  folder_templates?: ProjectFolderTemplate[];
};

export type ProjectPhotoFolderRow = {
  id?: string | number;
  name: string;
  /** Display segment for the current tree level (e.g. "NM" for "KX1250-A/01/NM"). */
  displayName?: string;
  include_in_mail: boolean;
  photoCount: number;
  hasSubfolders?: boolean;
};

function parseIncludeInMail(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

export type ProjectUploadFile = {
  uri: string;
  type: string;
  name: string;
};

function normalizeFileItem(raw: unknown): ProjectFileItem | null {
  const item = asRecord(raw);
  if (!item) return null;
  const id = item.id ?? item.folder_id;
  const name = String(item.name || item.title || item.folder_name || "").trim();
  const folderName = String(item.folder_name || item.name || "").trim();
  const firstUrl = [
    item.shared_link,
    item.view_url,
    item.file_path,
    item.preview,
    item.thumbnail,
    item.download_url,
    item.url,
  ]
    .map((value) => String(value || "").trim())
    .find(Boolean);
  return {
    id: id != null && id !== "" ? id : undefined,
    name,
    folder_name: folderName || undefined,
    title: item.title != null ? String(item.title) : undefined,
    comment: item.comment != null ? String(item.comment) : undefined,
    shared_link: firstUrl,
    view_url: item.view_url != null ? String(item.view_url) : undefined,
    file_path: item.file_path != null ? String(item.file_path) : undefined,
    file_extension: item.file_extension != null ? String(item.file_extension) : undefined,
    file_type: item.file_type != null ? String(item.file_type) : undefined,
    include_in_mail: parseIncludeInMail(item.include_in_mail),
  };
}

const MAX_FILE_PARSE_DEPTH = 20;
const MAX_FILE_PARSE_ITEMS = 8000;

function appendFileItems(target: ProjectFileItem[], items: ProjectFileItem[]) {
  if (!Array.isArray(items) || !items.length) return;
  const room = MAX_FILE_PARSE_ITEMS - target.length;
  if (room <= 0) return;
  const limit = Math.min(items.length, room);
  for (let i = 0; i < limit; i += 1) {
    const item = items[i];
    if (item) target.push(item);
  }
}

function parseFileList(raw: unknown, parentPath = "", depth = 0): ProjectFileItem[] {
  if (depth > MAX_FILE_PARSE_DEPTH) return [];
  try {
    if (Array.isArray(raw)) {
      const out: ProjectFileItem[] = [];
      raw.forEach((entry) => {
        if (out.length >= MAX_FILE_PARSE_ITEMS) return;
        try {
          if (typeof entry === "string") {
            const path = normalizeFolderPath(parentPath ? `${parentPath}/${entry}` : entry);
            if (path) out.push({ folder_name: path, name: path });
            return;
          }
          const item = normalizeFileItem(entry);
          if (!item || !(item.name || item.folder_name)) return;
          const own = normalizeFolderPath(item.folder_name || item.name);
          const full =
            parentPath && own && own !== parentPath && !own.startsWith(`${parentPath}/`)
              ? normalizeFolderPath(`${parentPath}/${own}`)
              : own || parentPath;
          if (full) {
            out.push({ ...item, folder_name: full, name: item.name || full });
          }
          const record = asRecord(entry);
          const nested = record?.subfolders ?? record?.children ?? record?.folders;
          if (nested) appendFileItems(out, parseFileList(nested, full || parentPath, depth + 1));
        } catch {
          // Skip a bad file/folder row instead of crashing the photos screen.
        }
      });
      return out;
    }

    const record = asRecord(raw);
    if (!record) return [];

    const out: ProjectFileItem[] = [];
    Object.entries(record).forEach(([key, value]) => {
      if (out.length >= MAX_FILE_PARSE_ITEMS) return;
      try {
        if (typeof value === "string") {
          const path = normalizeFolderPath(parentPath ? `${parentPath}/${value}` : value || key);
          if (path) out.push({ folder_name: path, name: path });
          return;
        }
        if (Array.isArray(value)) {
          const groupPath = normalizeFolderPath(parentPath ? `${parentPath}/${key}` : key);
          appendFileItems(
            out,
            parseFileList(value, groupPath, depth + 1).map((item) => ({
              ...item,
              folder_name: item.folder_name || groupPath,
            }))
          );
          return;
        }
        const item = normalizeFileItem(value);
        if (!item) return;
        const own = normalizeFolderPath(item.folder_name || item.name || key);
        if (own) out.push({ ...item, folder_name: own, name: item.name || own });
      } catch {
        // Skip a bad grouped row instead of crashing the photos screen.
      }
    });
    return out;
  } catch {
    return [];
  }
}

function parseFolderTemplates(raw: unknown): ProjectFolderTemplate[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      const item = asRecord(entry);
      if (!item) return null;
      const key = String(item.key ?? "").trim();
      const label = String(item.label ?? key).trim();
      if (!key) return null;
      const subfolders = Array.isArray(item.subfolders)
        ? item.subfolders.map((s) => String(s ?? "").trim()).filter(Boolean)
        : [];
      return { key, label, subfolders };
    })
    .filter((item): item is ProjectFolderTemplate => item != null);
}

function pickProjectFilesSource(raw: unknown): Record<string, unknown> {
  const root = asRecord(raw) ?? {};
  const nested = asRecord(root.data);
  if (
    nested &&
    (nested.folders != null ||
      nested.photos != null ||
      nested.documents != null ||
      nested.folder_templates != null)
  ) {
    return nested;
  }
  return root;
}

export function normalizeProjectFiles(data?: Partial<ProjectFilesData> | null): ProjectFilesData {
  return {
    folders: Array.isArray(data?.folders) ? data.folders : [],
    documents: Array.isArray(data?.documents) ? data.documents : [],
    photos: Array.isArray(data?.photos) ? data.photos : [],
    folder_templates: Array.isArray(data?.folder_templates) ? data.folder_templates : [],
  };
}

function parseProjectFiles(raw: unknown): ProjectFilesData {
  try {
    const root = asRecord(raw);
    const source = pickProjectFilesSource(raw);
    return normalizeProjectFiles({
      folders: parseFileList(source.folders),
      documents: parseFileList(source.documents),
      photos: parseFileList(source.photos),
      folder_templates: parseFolderTemplates(
        source.folder_templates ?? root?.folder_templates
      ),
    });
  } catch {
    return { folders: [], documents: [], photos: [] };
  }
}

function filePayload(files: ProjectUploadFile[]) {
  if (files.length === 1) return { file: files[0] };
  return { "files[]": files };
}

function optionalText(value?: string) {
  const next = value?.trim();
  return next ? next : undefined;
}

export function projectFolderName(item?: ProjectFileItem | null) {
  if (!item) return "";
  return String(item.folder_name || item.name || "").trim();
}

export function collectProjectFolderNames(data: ProjectFilesData) {
  const names = new Set<string>();
  (Array.isArray(data?.folders) ? data.folders : []).forEach((item) => {
    const name = projectFolderName(item);
    if (name) names.add(name);
  });
  (Array.isArray(data?.photos) ? data.photos : []).forEach((item) => {
    const name = projectFolderName(item);
    if (name) names.add(name);
  });
  return [...names];
}

export function normalizeFolderPath(raw?: string | string[] | null): string {
  const value = Array.isArray(raw) ? raw.join("/") : raw;
  return String(value || "")
    .split("/")
    .map((seg) => seg.trim())
    .filter(Boolean)
    .join("/");
}

/** Keep `/` out of Expo Router params so nested folder paths cannot break navigation. */
const FOLDER_ROUTE_SEP = "~";

export function encodeFolderRouteParam(path?: string | string[] | null): string {
  return normalizeFolderPath(path).split("/").join(FOLDER_ROUTE_SEP);
}

export function decodeFolderRouteParam(raw?: string | string[] | null): string {
  const joined = Array.isArray(raw) ? raw.join("/") : String(raw ?? "");
  let decoded = joined;
  try {
    decoded = decodeURIComponent(joined);
  } catch {
    decoded = joined;
  }
  if (decoded.includes(FOLDER_ROUTE_SEP) && !decoded.includes("/")) {
    return normalizeFolderPath(decoded.split(FOLDER_ROUTE_SEP).join("/"));
  }
  return normalizeFolderPath(decoded);
}

export function isFolderPathInside(path: string, parentPath: string): boolean {
  const cleanPath = normalizeFolderPath(path);
  const cleanParent = normalizeFolderPath(parentPath);
  if (!cleanParent) return Boolean(cleanPath);
  return cleanPath === cleanParent || cleanPath.startsWith(`${cleanParent}/`);
}

/**
 * Returns immediate child folder rows under `parentPath` ("" for root).
 * Photo counts are aggregated recursively across the folder and its subfolders.
 */
export function buildChildFolderRows(
  data: ProjectFilesData,
  parentPath = "",
  fallbackName = "Photos"
): ProjectPhotoFolderRow[] {
  const folders = Array.isArray(data?.folders) ? data.folders : [];
  const photos = Array.isArray(data?.photos) ? data.photos : [];
  const cleanParent = normalizeFolderPath(parentPath);
  const prefix = cleanParent ? `${cleanParent}/` : "";
  const map = new Map<string, ProjectPhotoFolderRow>();
  const folderByPath = new Map<string, ProjectFileItem>();

  folders.forEach((item) => {
    const full = normalizeFolderPath(projectFolderName(item));
    if (full) folderByPath.set(full, item);
  });

  const allPaths = new Set<string>();
  folders.forEach((item) => {
    const full = normalizeFolderPath(projectFolderName(item));
    if (full) allPaths.add(full);
  });
  photos.forEach((photo) => {
    const full = normalizeFolderPath(projectFolderName(photo) || fallbackName);
    if (full) allPaths.add(full);
  });

  allPaths.forEach((full) => {
    if (prefix && !full.startsWith(prefix)) return;
    const remainder = prefix ? full.slice(prefix.length) : full;
    if (!remainder) return;
    const segments = remainder.split("/").filter(Boolean);
    if (!segments.length) return;
    const childDisplay = segments[0];
    const childFullPath = prefix ? `${prefix}${childDisplay}` : childDisplay;
    const hasNested = segments.length > 1;

    const existing = map.get(childFullPath);
    if (existing) {
      if (hasNested) existing.hasSubfolders = true;
      return;
    }

    const folderRecord =
      folderByPath.get(childFullPath) ||
      folders.find((item) => {
        const path = normalizeFolderPath(projectFolderName(item));
        if (!path) return false;
        if (path === childFullPath) return true;
        return Boolean(prefix) && path === childDisplay && childFullPath === `${prefix}${childDisplay}`;
      });
    map.set(childFullPath, {
      id: folderRecord?.id,
      name: childFullPath,
      displayName: childDisplay,
      include_in_mail: Boolean(folderRecord?.include_in_mail),
      photoCount: 0,
      hasSubfolders: hasNested,
    });
  });

  photos.forEach((photo) => {
    const photoPath = normalizeFolderPath(projectFolderName(photo) || fallbackName);
    if (!photoPath) return;
    map.forEach((row) => {
      if (isFolderPathInside(photoPath, row.name)) {
        row.photoCount += 1;
      }
    });
  });

  return Array.from(map.values());
}

/** Folder rows for Photos list + mail switch (uses data.folders include_in_mail). */
export function buildPhotoFolderRows(data: ProjectFilesData, fallbackName = "Photos"): ProjectPhotoFolderRow[] {
  return buildChildFolderRows(data, "", fallbackName);
}

export function folderIncludeMap(data: ProjectFilesData): Record<string, boolean> {
  const map: Record<string, boolean> = {};
  (Array.isArray(data?.folders) ? data.folders : []).forEach((item) => {
    const name = projectFolderName(item);
    if (!name) return;
    map[name] = Boolean(item?.include_in_mail);
  });
  return map;
}

/** Photo ids from folders with Mail switch ON (include_in_mail). */
export function collectIncludeInMailPhotoIds(
  data: ProjectFilesData,
  fallbackFolderName = "Photos"
): Array<string | number> {
  const includeByFolder = folderIncludeMap(data);
  return (Array.isArray(data?.photos) ? data.photos : [])
    .filter((photo) => {
      const name = projectFolderName(photo) || fallbackFolderName;
      return includeByFolder[name] === true;
    })
    .map((photo) => projectFileId(photo))
    .filter((id): id is string | number => id != null && id !== "");
}

export async function fetchProjectFiles(projectId: string | number) {
  const ctx = await getUserContext();
  const response = await ApiService<unknown>(apiConstants.projectFiles, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
      project_id: projectId,
    },
  });

  if (!response?.status) {
    // Backend often returns status:false + "No data found" for empty files.
    if (isEmptyListResponse(response)) {
      return { folders: [], documents: [], photos: [] };
    }
    throw toAppApiError(response);
  }

  try {
    return parseProjectFiles(response.data ?? response);
  } catch {
    return { folders: [], documents: [], photos: [] };
  }
}

export async function uploadProjectDocument(
  projectId: string | number,
  files: ProjectUploadFile[],
  extras?: { title?: string; comment?: string }
) {
  if (!files.length) {
    throw toAppApiError({ message: "No file selected" });
  }

  const ctx = await getUserContext();
  const response = await ApiService(apiConstants.projectUploadDocument, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
      project_id: projectId,
      title: optionalText(extras?.title),
      comment: optionalText(extras?.comment),
      ...filePayload(files),
    },
  });

  if (!response?.status) {
    throw toAppApiError(response);
  }

  return response;
}

export async function createProjectPhotoFolders(
  projectId: string | number,
  folderCount: number,
  folderName: string,
  options?: { template?: string; parentFolder?: string }
) {
  const ctx = await getUserContext();
  const template = options?.template?.trim();
  const parentFolder = normalizeFolderPath(options?.parentFolder);
  const response = await ApiService(apiConstants.projectPhotoFolders, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
      project_id: projectId,
      folder_count: folderCount,
      folder_name: folderName,
      ...(template ? { template } : {}),
      ...(parentFolder ? { parent_folder: parentFolder } : {}),
    },
  });

  if (!response?.status) {
    throw toAppApiError(response);
  }

  return response;
}

export function projectFileId(item: ProjectFileItem) {
  return item.id;
}

function removeFileApiError(error: unknown): AppApiError {
  if (error instanceof AppApiError) {
    const fieldErrors = error.fieldErrors;
    if (fieldErrors?.project_id || fieldErrors?.file_id || fieldErrors?.type) {
      return error;
    }
    const message = String(error.message || "").trim();
    if (message && message !== "No Data Found" && message !== "No data found") {
      return error;
    }
  }

  const payload =
    error && typeof error === "object"
      ? (error as { message?: string; errors?: unknown; status_code?: number })
      : undefined;
  const message = String(payload?.message || "").trim();
  const fieldErrors = flattenFieldErrors(payload?.errors);

  return new AppApiError({
    kind: "server",
    message: message || "Something went wrong",
    statusCode: payload?.status_code,
    fieldErrors,
  });
}

export async function removeProjectFile(
  projectId: string | number,
  fileId: string | number,
  type: "document" | "photo"
) {
  const ctx = await getUserContext();
  try {
    const response = await ApiService(apiConstants.projectRemoveFile, {
      includeToken: true,
      customData: {
        relaties_id: ctx.relaties_id,
        role: ctx.role,
        user_id: ctx.user_id,
        project_id: projectId,
        file_id: fileId,
        type,
      },
    });

    if (response?.status) return response;
    throw removeFileApiError(response);
  } catch (error) {
    throw removeFileApiError(error);
  }
}

export async function uploadProjectPhoto(
  projectId: string | number,
  folderName: string,
  files: ProjectUploadFile[],
  extras?: { title?: string; comment?: string }
) {
  if (!files.length) {
    throw toAppApiError({ message: "No file selected" });
  }

  const ctx = await getUserContext();
  const response = await ApiService(apiConstants.projectUploadPhoto, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
      project_id: projectId,
      folder_name: folderName,
      title: optionalText(extras?.title),
      comment: optionalText(extras?.comment),
      ...filePayload(files),
    },
  });

  if (!response?.status) {
    throw toAppApiError(response);
  }

  return response;
}

export async function deleteProjectPhotoFolder(
  projectId: string | number,
  folderId: string | number
) {
  const ctx = await getUserContext();
  const response = await ApiService(apiConstants.projectDeletePhotoFolder, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
      project_id: projectId,
      folder_id: folderId,
    },
  });

  if (!response?.status) {
    throw toAppApiError(response);
  }

  return response;
}

export async function togglePhotoFolderMail(
  folderId: string | number,
  includeInMail: boolean
) {
  const ctx = await getUserContext();
  const response = await ApiService<{
    folder?: { id?: string | number; include_in_mail?: boolean | number | string };
  }>(apiConstants.projectTogglePhotoFolderMail, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
      folder_id: folderId,
      include_in_mail: includeInMail ? 1 : 0,
    },
  });

  if (!response?.status) {
    throw toAppApiError(response);
  }

  const folder = asRecord(response.data)?.folder ?? asRecord(response.data);
  const include =
    folder && "include_in_mail" in folder
      ? parseIncludeInMail(folder.include_in_mail)
      : includeInMail;

  return {
    ...response,
    include_in_mail: include,
    folder_id: folder?.id ?? folderId,
  };
}

/** "pdf" = one combined PDF (default). "jpg" = each selected photo as a separate JPG attachment. */
export type ProjectMailAttachmentMode = "pdf" | "jpg";

export type SendProjectMailOptions = {
  /**
   * Formulier submission id — same field website/APK use so backend can
   * include the form PDF with photos (form PDF as combined page).
   */
  formAnswerSheetId?: string | number | null;
  /** Omitted / "pdf" keeps the existing request payload unchanged. */
  attachmentMode?: ProjectMailAttachmentMode;
};

export async function sendProjectMail(
  projectId: string | number,
  contactRelatieId: string | number,
  documentIds: Array<string | number>,
  options?: SendProjectMailOptions
) {
  if (!documentIds.length) {
    throw toAppApiError({ message: "No document selected" });
  }

  const ctx = await getUserContext();
  const formAnswerSheetId = options?.formAnswerSheetId;
  const response = await ApiService(apiConstants.projectSendMail, {
    includeToken: true,
    customData: {
      relaties_id: ctx.relaties_id,
      role: ctx.role,
      user_id: ctx.user_id,
      project_id: projectId,
      contact_relatie_id: contactRelatieId,
      "document_ids[]": documentIds,
      // Backend combines form PDF + selected photos when this is set.
      ...(formAnswerSheetId != null && formAnswerSheetId !== ""
        ? {
            project_form_answer_sheet_id: formAnswerSheetId,
            form_answer_sheet_id: formAnswerSheetId,
          }
        : {}),
      // Backend sends 1 combined PDF ("pdf", default) or separate JPG attachments ("jpg").
      send_mode: options?.attachmentMode === "jpg" ? "jpg" : "pdf",
    },
  });

  if (!response?.status) {
    throw toAppApiError(response);
  }

  return response;
}
