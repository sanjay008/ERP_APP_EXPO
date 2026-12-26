import React, { useCallback, useContext, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import FallBackImage from "../../Components/FallBackImage";
import ConfirmBottomSheet from "../../Components/ConfirmBottomSheet";
import HtmlContent from "../../Components/HtmlContent";
import TriStateSwitch from "../../Components/TriStateSwitch";
import { RegisterBackContext } from "../../constants/GoBackContext";
import { useAppData } from "../../context/AppDataContext";
import {
  buildPhotoFolderRows,
  deleteProjectPhotoFolder,
  encodeFolderRouteParam,
  fetchProjectFiles,
  isFolderPathInside,
  normalizeProjectFiles,
  projectFileId,
  projectFolderName,
  togglePhotoFolderMail,
  uploadProjectDocument,
  type ProjectFileItem,
  type ProjectFilesData,
  type ProjectPhotoFolderRow,
} from "../../services/projectService";
import {
  applyFolderMailSelection,
  getFolderMailSelection,
  getFolderSelectionState,
  getParentSelectionState,
  getPhotoMailSelection,
  nextValueFromTriState,
  setFolderMailSelection,
  setFolderPhotosMailSelection,
  setManyFolderMailSelection,
  restoreFolderMailSelection,
  type PhotoMailSelectionMap,
} from "../../utils/projectPhotoSelection";
import { getDropboxDirectLink } from "../../services/eventService";
import { isEmptyParsedError, parseApiError } from "../../utils/apiError";
import { hasPermission } from "../../utils/permissionFlags";
import { pickTicketDocuments } from "../../utils/ticketFilePicker";
import { AppColors } from "../../utils/theme";
import { FONTS } from "../../utils/FONTS";
import { CONNECTION_UI } from "../../utils/connectionTheme";
import { LIST_CARD_SHADOW } from "../../utils/listScreenStyles";
import { Images } from "../../utils/Images";
import { Colors } from "../../utils/colors";

type Props = {
  projectId?: string | number;
  mode?: "all" | "documents" | "photos";
};

type BusyKey = "document" | "folder" | `mail:${string}` | `photo:${string}` | null;

export function projectFileUrl(item: ProjectFileItem) {
  const raw =
    item.shared_link ||
    item.view_url ||
    item.file_path ||
    "";
  return getDropboxDirectLink(raw) || raw;
}

export function projectFileLabel(item: ProjectFileItem, fallback = "Document") {
  const title = String(item.title || "").trim();
  if (title) return title;
  const raw = String(item.name || "").trim();
  if (raw && !/^https?:\/\//i.test(raw) && !raw.includes("/")) return raw;
  const fromUrl = String(item.shared_link || raw)
    .split("?")[0]
    .split("/")
    .pop();
  if (fromUrl) {
    try {
      return decodeURIComponent(fromUrl);
    } catch {
      return fromUrl;
    }
  }
  return fallback;
}

export function projectFileComment(item: ProjectFileItem) {
  return String(item.comment || "").trim();
}

export function projectFileShortLabel(item: ProjectFileItem, max = 10) {
  const label = projectFileLabel(item, "").trim();
  if (!label) return "";
  if (label.length <= max) return label;
  return `${label.slice(0, max)}…`;
}

function fileExtension(item: ProjectFileItem) {
  const source = `${item.file_extension || ""} ${item.title || ""} ${item.name || ""} ${item.shared_link || ""} ${item.view_url || ""} ${item.file_path || ""}`.toLowerCase();
  return source.match(/\.([a-z0-9]+)(?:\?|$|&|\/)/)?.[1] || String(item.file_extension || "").replace(/^\./, "").toLowerCase();
}

const DOC_EXTS = ["pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "zip", "rar"];

export function projectFileThumb(item: ProjectFileItem) {
  const ext = fileExtension(item);
  const url = projectFileUrl(item);
  const type = String(item.file_type || "").toLowerCase();
  if (type === "pdf" || ext === "pdf") return { kind: "pdf" as const, uri: url };
  if (DOC_EXTS.includes(ext) && type !== "image") return { kind: "doc" as const, uri: url };
  if (url) return { kind: "image" as const, uri: url };
  return { kind: "doc" as const, uri: "" };
}

async function openSharedLink(url: string) {
  if (!url) return;
  const supported = await Linking.canOpenURL(url);
  if (supported) await Linking.openURL(url);
  else await Linking.openURL(url).catch(() => undefined);
}

function OverlayLoader({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <View style={styles.overlay}>
      <ActivityIndicator color={AppColors.primary} />
    </View>
  );
}

function AddButton({
  onPress,
  loading,
  disabled,
}: {
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      style={[styles.addBtn, (disabled || loading) && styles.addBtnDisabled]}
      disabled={disabled || loading}
    >
      {loading ? (
        <ActivityIndicator color={AppColors.white} size="small" />
      ) : (
        <FallBackImage source={Images.plusIcon} style={styles.addIcon} resizeMode="contain" />
      )}
    </Pressable>
  );
}

export default function ProjectFilesSections({ projectId, mode = "all" }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const { permissions } = useAppData();
  const { setToast } = useContext(RegisterBackContext);
  const loadedOnce = useRef(false);

  const canReadDocuments = hasPermission(permissions, "project_documents_mobile", "read");
  const canCreateDocuments = hasPermission(permissions, "project_documents_mobile", "create");
  const canReadPhotos = hasPermission(permissions, "project_photos_mobile", "read");
  const canCreatePhotos = hasPermission(permissions, "project_photos_mobile", "create");
  const canDeletePhotos =
    hasPermission(permissions, "project_photos_mobile", "delete") || canCreatePhotos;
  const SHOW_FOLDER_DELETE_ACTION = false;

  const [files, setFiles] = useState<ProjectFilesData>({
    folders: [],
    documents: [],
    photos: [],
  });
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<BusyKey>(null);
  const [selectionMap, setSelectionMap] = useState<PhotoMailSelectionMap>({});
  const [pendingDeleteFolder, setPendingDeleteFolder] = useState<ProjectPhotoFolderRow | null>(null);
  const [deletingFolder, setDeletingFolder] = useState(false);

  const busy = Boolean(busyKey);
  const safeFiles = useMemo(() => normalizeProjectFiles(files), [files]);
  const folderRows = useMemo(() => {
    try {
      const rows = buildPhotoFolderRows(safeFiles, t("Photos"));
      return Array.isArray(rows) ? rows : [];
    } catch {
      return [];
    }
  }, [safeFiles, t]);

  const photosByFolder = useMemo(() => {
    const map = new Map<string, ProjectFileItem[]>();
    folderRows.forEach((row) => {
      if (!row?.name) return;
      map.set(
        row.name,
        safeFiles.photos.filter((photo) =>
          isFolderPathInside(projectFolderName(photo) || t("Photos"), row.name)
        )
      );
    });
    return map;
  }, [safeFiles.photos, folderRows, t]);

  const folderStates = useMemo(() => {
    const states: Record<string, "all" | "partial" | "none"> = {};
    folderRows.forEach((folder) => {
      const list = photosByFolder.get(folder.name) ?? [];
      states[folder.name] = getFolderSelectionState(
        list,
        folder.include_in_mail,
        selectionMap
      );
    });
    return states;
  }, [folderRows, photosByFolder, selectionMap]);

  const parentState = useMemo(
    () => getParentSelectionState(folderRows.map((f) => folderStates[f.name] ?? "none")),
    [folderRows, folderStates]
  );

  const loadFiles = useCallback(async (silent = false) => {
    if (projectId == null || projectId === "") return;
    try {
      if (!silent) setLoading(true);
      const [fetched, savedSelection, savedFolderMail] = await Promise.all([
        fetchProjectFiles(projectId),
        getPhotoMailSelection(projectId),
        getFolderMailSelection(projectId),
      ]);
      const normalized = normalizeProjectFiles(fetched);
      setFiles({
        ...normalized,
        folders: applyFolderMailSelection(normalized.folders, savedFolderMail),
      });
      setSelectionMap(savedSelection && typeof savedSelection === "object" ? savedSelection : {});
      loadedOnce.current = true;
    } catch (error) {
      const parsed = parseApiError(error, t("Something went wrong"));
      // Empty files is valid — don't spam toast on focus refresh.
      if (silent && isEmptyParsedError(parsed)) return;
      setToast({
        top: 45,
        text: parsed.message,
        type: "error",
        visible: true,
      });
    } finally {
      setLoading(false);
    }
  }, [projectId, setToast, t]);

  useFocusEffect(
    useCallback(() => {
      void loadFiles(loadedOnce.current);
    }, [loadFiles])
  );

  const showError = (error: unknown) => {
    setToast({
      top: 45,
      text: parseApiError(error, t("Something went wrong")).message,
      type: "error",
      visible: true,
    });
  };

  const uploadDocuments = async () => {
    if (projectId == null || projectId === "" || busy) return;
    const picked = await pickTicketDocuments();
    if (!picked.ok) {
      if (picked.reason === "permission") {
        setToast({
          top: 45,
          text: t("Permission required to access photos"),
          type: "error",
          visible: true,
        });
      }
      return;
    }
    try {
      setBusyKey("document");
      await uploadProjectDocument(projectId, picked.assets);
      await loadFiles(true);
    } catch (error) {
      showError(error);
    } finally {
      setBusyKey(null);
    }
  };

  const onToggleFolderMail = async (
    folderId: string | number | undefined,
    folderName: string,
    nextValue: boolean
  ) => {
    if (projectId == null || projectId === "") return;
    const key = `mail:${String(folderId ?? folderName)}` as const;
    if (busyKey === key) return;

    const folderPhotos = photosByFolder.get(folderName) ?? [];
    const folderPhotoIds = folderPhotos
      .map((p) => projectFileId(p))
      .filter((id): id is string | number => id != null && id !== "");

    const previous = safeFiles.folders.map((item) => ({ ...item }));
    const previousSelection = { ...selectionMap };

    // Immediately update all images in this folder to match nextValue (all -> green, none -> red)
    const nextSelection = await setFolderPhotosMailSelection(
      projectId,
      folderPhotoIds,
      nextValue
    );
    setSelectionMap(nextSelection);
    await setFolderMailSelection(projectId, folderName, nextValue);
    const nestedPaths = safeFiles.folders
      .map((item) => projectFolderName(item))
      .filter((path) => path && isFolderPathInside(path, folderName));
    if (nestedPaths.length) {
      await setManyFolderMailSelection(projectId, nestedPaths, nextValue);
    }

    setFiles((prev) => ({
      ...prev,
      folders: (Array.isArray(prev.folders) ? prev.folders : []).map((item) =>
        isFolderPathInside(projectFolderName(item), folderName) ||
        (folderId != null && String(item.id) === String(folderId))
          ? { ...item, include_in_mail: nextValue }
          : item
      ),
    }));

    const toggleId =
      folderId != null && folderId !== ""
        ? folderId
        : safeFiles.folders.find(
            (item) =>
              projectFolderName(item) === folderName && item.id != null && item.id !== ""
          )?.id;

    if (toggleId == null || toggleId === "") return;

    try {
      setBusyKey(key);
      await togglePhotoFolderMail(toggleId, nextValue);
      setFiles((prev) => ({
        ...prev,
        folders: (Array.isArray(prev.folders) ? prev.folders : []).map((item) =>
          isFolderPathInside(projectFolderName(item), folderName) ||
          (folderId != null && String(item.id) === String(folderId))
            ? { ...item, include_in_mail: nextValue }
            : item
        ),
      }));
    } catch (error) {
      setFiles((prev) => ({ ...normalizeProjectFiles(prev), folders: previous }));
      setSelectionMap(previousSelection);
      await restoreFolderMailSelection(projectId, previous);
      if (folderPhotoIds.length) {
        await setFolderPhotosMailSelection(projectId, folderPhotoIds, !nextValue);
      }
      showError(error);
    } finally {
      setBusyKey(null);
    }
  };

  const onToggleAllFoldersMail = async (nextValue: boolean) => {
    if (projectId == null || projectId === "" || busy) return;
    const key = "mail:all" as const;
    if (!folderRows.length) return;

    const allPhotoIds = safeFiles.photos
      .map((p) => projectFileId(p))
      .filter((id): id is string | number => id != null && id !== "");

    const previous = safeFiles.folders.map((item) => ({ ...item }));
    const previousSelection = { ...selectionMap };

    const nextSelection = await setFolderPhotosMailSelection(
      projectId,
      allPhotoIds,
      nextValue
    );
    setSelectionMap(nextSelection);
    await setManyFolderMailSelection(
      projectId,
      safeFiles.folders.map((item) => projectFolderName(item)).filter(Boolean),
      nextValue
    );
    setFiles((prev) => ({
      ...prev,
      folders: (Array.isArray(prev.folders) ? prev.folders : []).map((item) => ({
        ...item,
        include_in_mail: nextValue,
      })),
    }));

    const toggleable = folderRows
      .map((row) => row.id)
      .filter((id): id is string | number => id != null && id !== "");
    if (!toggleable.length) return;

    try {
      setBusyKey(key);
      await Promise.all(
        toggleable.map((id) => togglePhotoFolderMail(id, nextValue))
      );
    } catch (error) {
      setFiles((prev) => ({ ...normalizeProjectFiles(prev), folders: previous }));
      setSelectionMap(previousSelection);
      await restoreFolderMailSelection(projectId, previous);
      showError(error);
    } finally {
      setBusyKey(null);
    }
  };

  const confirmDeleteFolder = async () => {
    if (!projectId || !pendingDeleteFolder || pendingDeleteFolder.id == null || deletingFolder) {
      return;
    }
    try {
      setDeletingFolder(true);
      const response = await deleteProjectPhotoFolder(projectId, pendingDeleteFolder.id);
      setPendingDeleteFolder(null);
      setToast({
        visible: true,
        text: response.message || t("Folder deleted"),
        type: "success",
      });
      await loadFiles();
    } catch (error) {
      showError(error);
    } finally {
      setDeletingFolder(false);
    }
  };

  const showDocuments = (mode === "all" || mode === "documents") && canReadDocuments;
  const showPhotos = (mode === "all" || mode === "photos") && canReadPhotos;

  return (
    <>
      {showDocuments ? (
        <>
      <View style={styles.sectionTitleRow}>
        <Text style={styles.sectionTitle}>{t("Documents")}</Text>
        {canCreateDocuments ? (
          <AddButton
            onPress={() => void uploadDocuments()}
            loading={busyKey === "document"}
            disabled={busy && busyKey !== "document"}
          />
        ) : null}
      </View>
      <View style={styles.card}>
        {loading ? (
          <ActivityIndicator color={AppColors.primary} />
        ) : safeFiles.documents.length ? (
          <View style={styles.docGrid}>
            {safeFiles.documents.map((item, index) => {
              const url = projectFileUrl(item);
              const thumb = projectFileThumb(item);
              const title = projectFileShortLabel(item, 10);
              const comment = projectFileComment(item);
              return (
                <Pressable
                  key={`doc-${item.id ?? index}`}
                  style={styles.docCell}
                  onPress={() => void openSharedLink(url)}
                  disabled={!url}
                >
                  <View style={styles.docThumb}>
                    <FallBackImage
                      source={
                        thumb.kind === "image" && thumb.uri
                          ? { uri: thumb.uri }
                          : thumb.kind === "pdf"
                            ? Images.PdfLogo
                            : Images.documentlogo
                      }
                      fallbackImage={thumb.kind === "pdf" ? Images.PdfLogo : Images.documentlogo}
                      style={thumb.kind === "image" ? styles.docThumbImage : styles.docThumbIcon}
                      resizeMode={thumb.kind === "image" ? "cover" : "contain"}
                    />
                  </View>
                  {title ? (
                    <Text style={styles.docName} numberOfLines={1}>
                      {title}
                    </Text>
                  ) : null}
                  {comment ? <HtmlContent html={comment} variant="note" /> : null}
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Text style={styles.empty}>{t("No documents")}</Text>
        )}
        <OverlayLoader visible={busyKey === "document"} />
      </View>
        </>
      ) : null}

      {showPhotos ? (
        <>
      <View style={styles.sectionTitleRow}>
        <Text style={styles.sectionTitle}>{t("Photos")}</Text>
        {folderRows.length > 0 ? (
          <TriStateSwitch
            state={parentState}
            disabled={busy}
            onPress={() => void onToggleAllFoldersMail(nextValueFromTriState(parentState))}
          />
        ) : null}
        {canCreatePhotos ? (
          <AddButton
            onPress={() => {
              if (!projectId || busy) return;
              router.push({
                pathname: "/(app)/projects/create-folder",
                params: { projectId: String(projectId) },
              });
            }}
            disabled={busy}
          />
        ) : null}
      </View>
      <View style={styles.card}>
        {loading ? (
          <ActivityIndicator color={AppColors.primary} />
        ) : folderRows.length ? (
          folderRows.map((folder, index) => {
            if (!folder?.name) return null;
            const openFolder = () => {
              try {
                router.push({
                  pathname: "/(app)/projects/photos",
                  params: {
                    projectId: String(projectId ?? ""),
                    folder: encodeFolderRouteParam(folder.name),
                  },
                });
              } catch {
                setToast({
                  top: 45,
                  text: t("Something went wrong"),
                  type: "error",
                  visible: true,
                });
              }
            };
            const mailBusy = busyKey === `mail:${String(folder.id ?? folder.name)}`;
            return (
              <View
                key={`${folder.id ?? "name"}-${folder.name}`}
                style={[styles.folderRow, index === folderRows.length - 1 && styles.folderRowLast]}
              >
                <Pressable style={styles.folderMain} onPress={openFolder}>
                  <View style={styles.folderIconWrap}>
                    <Ionicons name="folder" size={16} color={AppColors.primary} />
                  </View>
                  <Text style={styles.folderTitle} numberOfLines={1}>
                    {folder.displayName || folder.name}
                  </Text>
                </Pressable>
                <TriStateSwitch
                  state={folderStates[folder.name] ?? (folder.include_in_mail ? "all" : "none")}
                  disabled={mailBusy || busyKey === "mail:all"}
                  onPress={() => {
                    const currentState =
                      folderStates[folder.name] ??
                      (folder.include_in_mail ? "all" : "none");
                    void onToggleFolderMail(
                      folder.id,
                      folder.name,
                      nextValueFromTriState(currentState)
                    );
                  }}
                />
                {SHOW_FOLDER_DELETE_ACTION &&
                canDeletePhotos &&
                folder.id != null &&
                folder.id !== "" ? (
                  <Pressable
                    style={styles.folderDeleteBtn}
                    onPress={() => setPendingDeleteFolder(folder)}
                    disabled={busy || deletingFolder}
                    hitSlop={6}
                  >
                    <Ionicons name="trash-outline" size={18} color="#DC2626" />
                  </Pressable>
                ) : null}
                <Pressable style={styles.folderMeta} onPress={openFolder} hitSlop={6}>
                  {folder.photoCount > 0 ? (
                    <Text style={styles.folderCount}>{folder.photoCount}</Text>
                  ) : null}
                  <Ionicons name="chevron-forward" size={18} color={AppColors.subtitle} />
                </Pressable>
              </View>
            );
          })
        ) : (
          <Text style={styles.empty}>{t("No photos")}</Text>
        )}
      </View>
        </>
      ) : null}
      <ConfirmBottomSheet
        visible={Boolean(pendingDeleteFolder)}
        title={t("Delete folder")}
        message={t("Are you sure you want to delete this folder and all its subfolders and photos?")}
        confirmText={t("Yes, Delete")}
        cancelText={t("Cancel")}
        loading={deletingFolder}
        onClose={() => {
          if (deletingFolder) return;
          setPendingDeleteFolder(null);
        }}
        onConfirm={() => {
          void confirmDeleteFolder();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 16,
    marginBottom: 10,
    gap: 10,
  },
  sectionTitle: {
    flex: 1,
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 16,
    color: AppColors.black,
  },
  addBtn: {
    width: 28,
    height: 28,
    borderRadius: 4,
    backgroundColor: AppColors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  addBtnDisabled: {
    opacity: 0.7,
  },
  addIcon: {
    width: 14,
    height: 14,
    tintColor: AppColors.white,
  },
  card: {
    backgroundColor: AppColors.white,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: CONNECTION_UI.cardBorder,
    padding: 14,
    marginBottom: CONNECTION_UI.cardGap,
    overflow: "hidden",
    ...LIST_CARD_SHADOW,
  },
  empty: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 14,
    color: AppColors.subtitle,
  },
  docGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  docCell: {
    width: 72,
    alignItems: "center",
    gap: 6,
  },
  docThumb: {
    width: 72,
    height: 72,
    borderRadius: 4,
    backgroundColor: "#F4F7FA",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  docThumbImage: {
    width: "100%",
    height: "100%",
  },
  docThumbIcon: {
    width: 28,
    height: 28,
  },
  docName: {
    width: "100%",
    textAlign: "center",
    fontFamily: FONTS.LexendMedium,
    fontSize: 11,
    color: AppColors.black,
  },
  fileComment: {
    width: "100%",
    textAlign: "center",
    fontFamily: FONTS.LexendRegular,
    fontSize: 10,
    lineHeight: 13,
    color: AppColors.subtitle,
  },
  commentInput: {
    height: 88,
    paddingTop: 12,
    paddingBottom: 12,
  },
  modalRoot: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  modalSheet: {
    backgroundColor: Colors.white,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 10,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  modalTitleWrap: {
    flex: 1,
    gap: 2,
    paddingRight: 8,
  },
  modalTitle: {
    fontSize: 16,
    fontFamily: FONTS.OutfitSemiBold,
    color: Colors.black,
  },
  modalSubtitle: {
    fontSize: 12,
    fontFamily: FONTS.LexendRegular,
    color: AppColors.subtitle,
  },
  closeBtn: {
    width: 36,
    height: 36,
    backgroundColor: Colors.dicline,
    borderColor: Colors.dicline,
  },
  photoSheetBody: {
    gap: 12,
    paddingBottom: 4,
  },
  folderSelectBlock: {
    gap: 8,
  },
  folderSelect: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 7,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: AppColors.white,
  },
  folderSelectIcon: {
    width: 32,
    height: 32,
    borderRadius: 4,
    backgroundColor: "#EAF1FF",
    alignItems: "center",
    justifyContent: "center",
  },
  folderSelectText: {
    flex: 1,
    fontFamily: FONTS.LexendMedium,
    fontSize: 14,
    color: AppColors.black,
  },
  folderSelectPlaceholder: {
    color: Colors.placeholder,
  },
  pendingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  pendingThumb: {
    width: 52,
    height: 52,
    borderRadius: 4,
    overflow: "hidden",
    backgroundColor: CONNECTION_UI.surface,
  },
  pendingImage: {
    width: "100%",
    height: "100%",
  },
  pendingMore: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EEF1F5",
  },
  pendingMoreText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 12,
    color: AppColors.black,
  },
  actionList: {
    gap: 10,
  },
  actionCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: "#EEF1F5",
    borderRadius: 7,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: "#FBFCFD",
  },
  actionIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 4,
    backgroundColor: "#EAF1FF",
    alignItems: "center",
    justifyContent: "center",
  },
  actionIconPrimary: {
    backgroundColor: AppColors.primary,
  },
  actionTextWrap: {
    flex: 1,
    gap: 2,
  },
  actionTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.black,
  },
  actionHint: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 12,
    color: AppColors.subtitle,
  },
  detailsWrap: {
    gap: 10,
  },
  optionalNote: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 12,
    color: AppColors.subtitle,
    marginBottom: 2,
  },
  label: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.black,
  },
  input: {
    height: 50,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 7,
    paddingHorizontal: 14,
    fontFamily: FONTS.LexendMedium,
    fontSize: 14,
    color: AppColors.black,
    backgroundColor: AppColors.white,
  },
  saveBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 7,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnDisabled: {
    opacity: 0.85,
  },
  saveBtnText: {
    color: AppColors.white,
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
  },
  secondaryBtn: {
    minHeight: 44,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 14,
    color: AppColors.black,
  },
  folderCardFirst: {
    marginTop: 0,
  },
  folderCard: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: "#EEF1F5",
    borderRadius: 7,
    padding: 12,
    backgroundColor: "#FBFCFD",
    overflow: "hidden",
  },
  folderHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  },
  folderIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 4,
    backgroundColor: "#EAF1FF",
    alignItems: "center",
    justifyContent: "center",
  },
  folderDeleteBtn: {
    padding: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  folderTitle: {
    flex: 1,
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.black,
  },
  folderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF1F5",
  },
  folderRowLast: {
    borderBottomWidth: 0,
  },
  folderMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  folderMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingLeft: 2,
  },
  folderSwitch: {
    transform: [{ scaleX: 0.88 }, { scaleY: 0.88 }],
  },
  folderCount: {
    minWidth: 20,
    textAlign: "center",
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 13,
    color: AppColors.primary,
  },
  photoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  photoCell: {
    width: 72,
    alignItems: "center",
    gap: 6,
  },
  photoThumb: {
    width: 72,
    height: 72,
    borderRadius: 4,
    overflow: "hidden",
    backgroundColor: CONNECTION_UI.surface,
  },
  photo: {
    width: "100%",
    height: "100%",
  },
  photoFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(255,255,255,0.72)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 2,
  },
});
