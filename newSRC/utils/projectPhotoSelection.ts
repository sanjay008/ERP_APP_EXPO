import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  projectFileId,
  projectFolderName,
  type ProjectFileItem,
  type ProjectFilesData,
} from "../services/projectService";
import type { TriState } from "../Components/TriStateSwitch";

export type PhotoMailSelectionMap = Record<string, boolean>;

function storageKey(projectId: string | number) {
  return `project_photo_mail_selection_v1:${String(projectId)}`;
}

function folderMailStorageKey(projectId: string | number) {
  return `project_photo_folder_mail_v1:${String(projectId)}`;
}

export type FolderMailSelectionMap = Record<string, boolean>;

export async function getFolderMailSelection(
  projectId: string | number
): Promise<FolderMailSelectionMap> {
  try {
    const raw = await AsyncStorage.getItem(folderMailStorageKey(projectId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as FolderMailSelectionMap) : {};
  } catch {
    return {};
  }
}

export async function setFolderMailSelection(
  projectId: string | number,
  folderPath: string,
  includeInMail: boolean
): Promise<FolderMailSelectionMap> {
  const current = await getFolderMailSelection(projectId);
  const key = String(folderPath || "").trim();
  if (!key) return current;
  const next: FolderMailSelectionMap = { ...current, [key]: includeInMail };
  try {
    await AsyncStorage.setItem(folderMailStorageKey(projectId), JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export async function setManyFolderMailSelection(
  projectId: string | number,
  folderPaths: string[],
  includeInMail: boolean
): Promise<FolderMailSelectionMap> {
  const current = await getFolderMailSelection(projectId);
  const next: FolderMailSelectionMap = { ...current };
  folderPaths.forEach((path) => {
    const key = String(path || "").trim();
    if (key) next[key] = includeInMail;
  });
  try {
    await AsyncStorage.setItem(folderMailStorageKey(projectId), JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export async function restoreFolderMailSelection(
  projectId: string | number,
  folders: Array<{ folder_name?: string; name?: string; include_in_mail?: boolean }>
): Promise<FolderMailSelectionMap> {
  const current = await getFolderMailSelection(projectId);
  const next: FolderMailSelectionMap = { ...current };
  (Array.isArray(folders) ? folders : []).forEach((item) => {
    const key = String(item?.folder_name || item?.name || "").trim();
    if (key) next[key] = Boolean(item?.include_in_mail);
  });
  try {
    await AsyncStorage.setItem(folderMailStorageKey(projectId), JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function applyFolderMailSelection<T extends { folder_name?: string; name?: string; include_in_mail?: boolean }>(
  folders: T[],
  overrides: FolderMailSelectionMap
): T[] {
  if (!Array.isArray(folders) || !overrides || typeof overrides !== "object") {
    return Array.isArray(folders) ? folders : [];
  }
  return folders.map((item) => {
    const path = String(item?.folder_name || item?.name || "")
      .split("/")
      .map((seg) => seg.trim())
      .filter(Boolean)
      .join("/");
    if (!path || !Object.prototype.hasOwnProperty.call(overrides, path)) return item;
    return { ...item, include_in_mail: Boolean(overrides[path]) };
  });
}

export async function getPhotoMailSelection(
  projectId: string | number
): Promise<PhotoMailSelectionMap> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(projectId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as PhotoMailSelectionMap) : {};
  } catch {
    return {};
  }
}

export async function setPhotoMailSelection(
  projectId: string | number,
  photoId: string | number,
  selected: boolean
): Promise<PhotoMailSelectionMap> {
  const current = await getPhotoMailSelection(projectId);
  const next: PhotoMailSelectionMap = {
    ...current,
    [String(photoId)]: selected,
  };
  try {
    await AsyncStorage.setItem(storageKey(projectId), JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export async function setFolderPhotosMailSelection(
  projectId: string | number,
  photoIds: Array<string | number>,
  selected: boolean
): Promise<PhotoMailSelectionMap> {
  const current = await getPhotoMailSelection(projectId);
  const next: PhotoMailSelectionMap = { ...current };
  photoIds.forEach((id) => {
    next[String(id)] = selected;
  });
  try {
    await AsyncStorage.setItem(storageKey(projectId), JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function isPhotoSelectedForMail(
  photoId: string | number | undefined,
  folderIncludeInMail: boolean,
  overrides: PhotoMailSelectionMap
): boolean {
  if (photoId == null || photoId === "") return folderIncludeInMail;
  const key = String(photoId);
  if (Object.prototype.hasOwnProperty.call(overrides, key)) {
    return Boolean(overrides[key]);
  }
  return folderIncludeInMail;
}

export function getFolderSelectionState(
  photosInFolder: ProjectFileItem[],
  folderIncludeInMail: boolean,
  overrides: PhotoMailSelectionMap
): TriState {
  const photos = Array.isArray(photosInFolder) ? photosInFolder : [];
  if (!photos.length) {
    return folderIncludeInMail ? "all" : "none";
  }
  let selectedCount = 0;
  for (const photo of photos) {
    if (isPhotoSelectedForMail(projectFileId(photo), folderIncludeInMail, overrides)) {
      selectedCount += 1;
    }
  }
  if (selectedCount === 0) return "none";
  if (selectedCount === photos.length) return "all";
  return "partial";
}

export function getParentSelectionState(folderStates: TriState[]): TriState {
  if (!folderStates.length) return "none";
  const allGreen = folderStates.every((s) => s === "all");
  if (allGreen) return "all";
  const allRed = folderStates.every((s) => s === "none");
  if (allRed) return "none";
  return "partial";
}

/**
 * Workflow 1 & 2:
 * - Red ("none") -> ON (true => Green / all selected)
 * - Green ("all") or Orange ("partial") -> OFF (false => Red / none selected)
 */
export function nextValueFromTriState(state: TriState): boolean {
  return state === "none";
}

export async function resolveSelectedMailPhotoIds(
  projectId: string | number,
  data: ProjectFilesData,
  fallbackFolderName = "Photos"
): Promise<Array<string | number>> {
  const overrides = await getPhotoMailSelection(projectId);
  const includeByFolder: Record<string, boolean> = {};
  (Array.isArray(data?.folders) ? data.folders : []).forEach((item) => {
    const name = projectFolderName(item);
    if (!name) return;
    includeByFolder[name] = Boolean(item?.include_in_mail);
  });

  return (Array.isArray(data?.photos) ? data.photos : [])
    .filter((photo) => {
      const name = projectFolderName(photo) || fallbackFolderName;
      const folderIncluded = includeByFolder[name] === true;
      return isPhotoSelectedForMail(projectFileId(photo), folderIncluded, overrides);
    })
    .map((photo) => projectFileId(photo))
    .filter((id): id is string | number => id != null && id !== "");
}
