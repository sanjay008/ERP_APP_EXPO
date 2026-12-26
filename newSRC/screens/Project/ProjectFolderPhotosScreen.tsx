import React, { useCallback, useContext, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import ScreenHeader from "../../Components/ScreenHeader";
import ApiFeedback from "../../Components/ApiFeedback";
import ConfirmBottomSheet from "../../Components/ConfirmBottomSheet";
import OptionBottomSheet from "../../Components/OptionBottomSheet";
import TriStateSwitch from "../../Components/TriStateSwitch";
import ImageCropModal, { type CroppedPhotoResult } from "../../Components/ImageCropModal";
import DocumentPreviewModal from "../Documents/DocumentPreviewModal";
import { RegisterBackContext } from "../../constants/GoBackContext";
import { useAppData } from "../../context/AppDataContext";
import { useApiErrorState } from "../../hooks/useApiErrorState";
import {
  buildChildFolderRows,
  decodeFolderRouteParam,
  deleteProjectPhotoFolder,
  encodeFolderRouteParam,
  fetchProjectFiles,
  isFolderPathInside,
  normalizeFolderPath,
  projectFileId,
  projectFolderName,
  removeProjectFile,
  togglePhotoFolderMail,
  uploadProjectPhoto,
  type ProjectFileItem,
  type ProjectFilesData,
  type ProjectPhotoFolderRow,
  type ProjectUploadFile,
} from "../../services/projectService";
import {
  applyFolderMailSelection,
  getFolderMailSelection,
  getFolderSelectionState,
  getPhotoMailSelection,
  isPhotoSelectedForMail,
  nextValueFromTriState,
  restoreFolderMailSelection,
  setFolderMailSelection,
  setFolderPhotosMailSelection,
  setManyFolderMailSelection,
  type PhotoMailSelectionMap,
} from "../../utils/projectPhotoSelection";
import { hasPermission } from "../../utils/permissionFlags";
import { useScreenInsets } from "../../utils/screenInsets";
import { pickProjectPhotos } from "../../utils/projectPhotoPicker";
import { buildFolderPhotoFilename } from "../../utils/projectPhotoNaming";
import { parseApiError } from "../../utils/apiError";
import { AppColors } from "../../utils/theme";
import { FONTS } from "../../utils/FONTS";
import { projectFileLabel, projectFileUrl } from "./ProjectFilesSections";

export default function ProjectFolderPhotosScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { top, scrollPadding } = useScreenInsets();
  const { permissions } = useAppData();
  const { setToast } = useContext(RegisterBackContext);
  const params = useLocalSearchParams<{ projectId?: string; folder?: string }>();
  const projectId = Array.isArray(params.projectId) ? params.projectId[0] : params.projectId;
  const folder = decodeFolderRouteParam(params.folder);
  const folderSegments = folder ? folder.split("/") : [];
  const headerFolderName = folderSegments.length
    ? folderSegments[folderSegments.length - 1]
    : t("Photos");

  const canCreate = hasPermission(permissions, "project_photos_mobile", "create");
  const canDelete =
    hasPermission(permissions, "project_photos_mobile", "delete") || canCreate;
  const SHOW_FOLDER_DELETE_ACTION = false;
  const { apiError, clearApiError, captureApiError } = useApiErrorState();
  const [filesData, setFilesData] = useState<ProjectFilesData>({
    folders: [],
    documents: [],
    photos: [],
  });
  const [photos, setPhotos] = useState<ProjectFileItem[]>([]);
  const [folderIncludeInMail, setFolderIncludeInMail] = useState(false);
  const [selectionMap, setSelectionMap] = useState<PhotoMailSelectionMap>({});
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [pendingDeleteFolder, setPendingDeleteFolder] = useState<ProjectPhotoFolderRow | null>(null);
  const [deletingFolder, setDeletingFolder] = useState(false);
  const [mailBusyPath, setMailBusyPath] = useState<string | null>(null);
  const [sourceSheet, setSourceSheet] = useState(false);
  const [preview, setPreview] = useState<ProjectFileItem | null>(null);
  const [cropTarget, setCropTarget] = useState<
    | { mode: "new"; uri: string; name: string }
    | { mode: "replace"; photo: ProjectFileItem; uri: string; name: string }
    | null
  >(null);
  const [savingCrop, setSavingCrop] = useState(false);

  const loadPhotos = useCallback(async () => {
    if (!projectId) return;
    try {
      setLoading(true);
      clearApiError();
      const [data, savedSelection, savedFolderMail] = await Promise.all([
        fetchProjectFiles(projectId),
        getPhotoMailSelection(projectId),
        getFolderMailSelection(projectId),
      ]);
      const folders = applyFolderMailSelection(
        Array.isArray(data?.folders) ? data.folders : [],
        savedFolderMail
      );
      const photosInProject = Array.isArray(data?.photos) ? data.photos : [];
      const matchedFolder = folders.find(
        (item) => normalizeFolderPath(projectFolderName(item)) === folder
      );
      setFilesData({
        folders,
        documents: Array.isArray(data?.documents) ? data.documents : [],
        photos: photosInProject,
        folder_templates: data?.folder_templates,
      });
      setFolderIncludeInMail(
        folder && Object.prototype.hasOwnProperty.call(savedFolderMail, folder)
          ? Boolean(savedFolderMail[folder])
          : Boolean(matchedFolder?.include_in_mail)
      );
      setSelectionMap(savedSelection && typeof savedSelection === "object" ? savedSelection : {});
      setPhotos(
        photosInProject.filter(
          (item) => normalizeFolderPath(projectFolderName(item)) === folder
        )
      );
    } catch (error) {
      captureApiError(error);
      setPhotos([]);
    } finally {
      setLoading(false);
    }
  }, [captureApiError, clearApiError, folder, projectId]);

  useFocusEffect(
    useCallback(() => {
      void loadPhotos();
    }, [loadPhotos])
  );

  const addPhotos = async (source: "camera" | "gallery") => {
    if (!projectId || !folder) return;
    const picked = await pickProjectPhotos(source);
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

    if (source === "camera" && picked.assets[0]) {
      setCropTarget({
        mode: "new",
        uri: picked.assets[0].uri,
        name: buildFolderPhotoFilename({
          folderPath: folder,
          existingCount: photos.length,
          extension: "jpg",
        }),
      });
      return;
    }

    const files: ProjectUploadFile[] = picked.assets.map((asset, index) => ({
      uri: asset.uri,
      type: asset.type || "image/jpeg",
      name: buildFolderPhotoFilename({
        folderPath: folder,
        existingCount: photos.length,
        indexOffset: index,
        extension: asset.file_extension || "jpg",
      }),
    }));

    try {
      setUploading(true);
      await uploadProjectPhoto(projectId, folder, files);
      await loadPhotos();
    } catch (error) {
      setToast({
        top: 45,
        text: parseApiError(error, t("Something went wrong")).message,
        type: "error",
        visible: true,
      });
    } finally {
      setUploading(false);
    }
  };

  const openCropExisting = (photo: ProjectFileItem) => {
    const url = projectFileUrl(photo);
    if (!url) return;
    setPreview(null);
    setCropTarget({
      mode: "replace",
      photo,
      uri: url,
      name: projectFileLabel(photo, `photo_${Date.now()}.jpg`),
    });
  };

  const handleSaveCropped = async (cropped: CroppedPhotoResult) => {
    if (!projectId || !folder || !cropTarget) return;
    try {
      setSavingCrop(true);
      await uploadProjectPhoto(projectId, folder, [
        {
          uri: cropped.uri,
          type: cropped.type || "image/jpeg",
          name: cropped.name,
        },
      ]);

      let deleteFailed = false;
      if (cropTarget.mode === "replace" && cropTarget.photo.id != null) {
        try {
          await removeProjectFile(projectId, cropTarget.photo.id, "photo");
        } catch {
          deleteFailed = true;
        }
      }

      setCropTarget(null);
      await loadPhotos();
      setToast({
        top: 45,
        text: deleteFailed
          ? t("Photo updated") + " (original could not be removed)"
          : t("Photo updated"),
        type: deleteFailed ? "info" : "success",
        visible: true,
      });
    } catch (error) {
      setToast({
        top: 45,
        text: parseApiError(error, t("Something went wrong")).message,
        type: "error",
        visible: true,
      });
    } finally {
      setSavingCrop(false);
    }
  };

  const photoList = Array.isArray(photos) ? photos : [];
  const selectedCount = photoList.filter((photo) =>
    isPhotoSelectedForMail(projectFileId(photo), folderIncludeInMail, selectionMap)
  ).length;

  const togglePhotoSelection = async (photo: ProjectFileItem) => {
    const id = projectFileId(photo);
    if (!projectId || id == null || id === "") return;
    const current = isPhotoSelectedForMail(id, folderIncludeInMail, selectionMap);
    const next = await setPhotoMailSelection(projectId, id, !current);
    setSelectionMap(next);
  };

  const toggleAllSelection = async (selectAll: boolean) => {
    if (!projectId) return;
    const ids = photos
      .map((photo) => projectFileId(photo))
      .filter((id): id is string | number => id != null && id !== "");
    if (!ids.length) return;
    const next = await setFolderPhotosMailSelection(projectId, ids, selectAll);
    setSelectionMap(next);
  };

  let childFolders: ProjectPhotoFolderRow[] = [];
  try {
    childFolders = buildChildFolderRows(filesData, folder, t("Photos"));
  } catch {
    childFolders = [];
  }

  const folderPathOf = (item: ProjectFileItem) =>
    normalizeFolderPath(projectFolderName(item));

  const applyFolderMailFlag = (
    folders: ProjectFileItem[],
    folderPath: string,
    includeInMail: boolean
  ) =>
    folders.map((item) => {
      const path = folderPathOf(item);
      const display = folderPath.split("/").filter(Boolean).pop() || "";
      const matched =
        isFolderPathInside(path, folderPath) ||
        (Boolean(folder) && path === display && folderPath === `${folder}/${display}`);
      return matched ? { ...item, include_in_mail: includeInMail } : item;
    });

  const toggleChildFolderSelection = async (
    child: ProjectPhotoFolderRow,
    currentState: "all" | "partial" | "none"
  ) => {
    if (!projectId || mailBusyPath) return;
    const childPath = normalizeFolderPath(child.name);
    const nextValue = nextValueFromTriState(currentState);
    const photosInFolder = Array.isArray(filesData.photos) ? filesData.photos : [];
    const ids = photosInFolder
      .filter((p) => isFolderPathInside(projectFolderName(p) || t("Photos"), childPath))
      .map((p) => projectFileId(p))
      .filter((id): id is string | number => id != null && id !== "");

    const previousFolders = filesData.folders.map((item) => ({ ...item }));
    const previousSelection = { ...selectionMap };

    if (ids.length) {
      const nextSelection = await setFolderPhotosMailSelection(projectId, ids, nextValue);
      setSelectionMap(nextSelection);
    }
    await setFolderMailSelection(projectId, childPath, nextValue);
    const nestedPaths = (Array.isArray(filesData.folders) ? filesData.folders : [])
      .map((item) => folderPathOf(item))
      .filter((path) => path && isFolderPathInside(path, childPath));
    if (nestedPaths.length) {
      await setManyFolderMailSelection(projectId, nestedPaths, nextValue);
    }
    setFilesData((prev) => ({
      ...prev,
      folders: applyFolderMailFlag(prev.folders, childPath, nextValue),
    }));

    const childDisplay = child.displayName || childPath.split("/").filter(Boolean).pop() || "";
    const matchedFolder = (Array.isArray(filesData.folders) ? filesData.folders : []).find((item) => {
      const path = folderPathOf(item);
      if (!path) return false;
      if (path === childPath) return true;
      return Boolean(folder) && path === childDisplay && childPath === `${folder}/${childDisplay}`;
    });
    const toggleId =
      child.id != null && child.id !== ""
        ? child.id
        : matchedFolder?.id;

    if (toggleId == null || toggleId === "") return;

    try {
      setMailBusyPath(childPath);
      await togglePhotoFolderMail(toggleId, nextValue);
      setFilesData((prev) => ({
        ...prev,
        folders: applyFolderMailFlag(prev.folders, childPath, nextValue),
      }));
    } catch (error) {
      setFilesData((prev) => ({ ...prev, folders: previousFolders }));
      setSelectionMap(previousSelection);
      await restoreFolderMailSelection(projectId, previousFolders);
      if (ids.length) {
        await setFolderPhotosMailSelection(projectId, ids, !nextValue);
      }
      setToast({
        top: 45,
        text: parseApiError(error, t("Something went wrong")).message,
        type: "error",
        visible: true,
      });
    } finally {
      setMailBusyPath(null);
    }
  };

  const confirmDeleteSubFolder = async () => {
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
      await loadPhotos();
    } catch (error) {
      setToast({
        visible: true,
        text: parseApiError(error, t("Something went wrong")).message,
        type: "error",
      });
    } finally {
      setDeletingFolder(false);
    }
  };

  return (
    <View style={[styles.container, { paddingTop: top }]}>
      <ScreenHeader
        title={headerFolderName}
        onBack={() => router.back()}
        createOnPress={canCreate ? () => setSourceSheet(true) : undefined}
      />

      {loading || apiError ? (
        <ApiFeedback loading={loading} error={apiError} onRetry={loadPhotos} />
      ) : (
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: scrollPadding }]}>
          {folderSegments.length > 1 ? (
            <Text style={styles.breadcrumb}>{folderSegments.join(" / ")}</Text>
          ) : null}

          {canCreate ? (
            <View style={styles.actionRow}>
              <Pressable
                style={[styles.addRow, styles.actionFlex]}
                onPress={() => setSourceSheet(true)}
                disabled={uploading}
              >
                {uploading ? (
                  <ActivityIndicator color={AppColors.primary} />
                ) : (
                  <Ionicons name="add-circle-outline" size={20} color={AppColors.primary} />
                )}
                <Text style={styles.addText} numberOfLines={1}>
                  {t("Upload photos")}
                </Text>
              </Pressable>
              <Pressable
                style={styles.subFolderBtn}
                onPress={() =>
                  router.push({
                    pathname: "/(app)/projects/create-folder",
                    params: {
                      projectId: String(projectId ?? ""),
                      parentFolder: encodeFolderRouteParam(folder),
                    },
                  })
                }
                disabled={uploading}
              >
                <Ionicons name="folder-open-outline" size={18} color={AppColors.primary} />
                <Text style={styles.subFolderBtnText} numberOfLines={1}>
                  {t("Create subfolder")}
                </Text>
              </Pressable>
            </View>
          ) : null}

          {childFolders.length ? (
            <View style={styles.subFolderCard}>
              {childFolders.map((sub, idx) => {
                const subPhotos = (Array.isArray(filesData.photos) ? filesData.photos : []).filter((p) =>
                  isFolderPathInside(projectFolderName(p) || t("Photos"), sub.name)
                );
                const subState = getFolderSelectionState(
                  subPhotos,
                  sub.include_in_mail,
                  selectionMap
                );
                const openSub = () =>
                  router.push({
                    pathname: "/(app)/projects/photos",
                    params: {
                      projectId: String(projectId ?? ""),
                      folder: encodeFolderRouteParam(sub.name),
                    },
                  });
                return (
                  <View
                    key={sub.name}
                    style={[
                      styles.subFolderRow,
                      idx === childFolders.length - 1 && styles.subFolderRowLast,
                    ]}
                  >
                    <Pressable style={styles.subFolderMain} onPress={openSub}>
                      <View style={styles.subFolderIconWrap}>
                        <Ionicons name="folder" size={16} color={AppColors.primary} />
                      </View>
                      <Text style={styles.subFolderTitle} numberOfLines={1}>
                        {sub.displayName || sub.name}
                      </Text>
                    </Pressable>
                    <TriStateSwitch
                      state={subState}
                      disabled={Boolean(mailBusyPath)}
                      onPress={() => void toggleChildFolderSelection(sub, subState)}
                    />
                    {SHOW_FOLDER_DELETE_ACTION &&
                    canDelete &&
                    sub.id != null &&
                    sub.id !== "" ? (
                      <Pressable
                        style={styles.subFolderDeleteBtn}
                        onPress={() => setPendingDeleteFolder(sub)}
                        disabled={deletingFolder}
                        hitSlop={6}
                      >
                        <Ionicons name="trash-outline" size={18} color="#DC2626" />
                      </Pressable>
                    ) : null}
                    <Pressable style={styles.subFolderMeta} onPress={openSub} hitSlop={6}>
                      {sub.photoCount > 0 ? (
                        <Text style={styles.subFolderCount}>{sub.photoCount}</Text>
                      ) : null}
                      <Ionicons name="chevron-forward" size={18} color={AppColors.subtitle} />
                    </Pressable>
                  </View>
                );
              })}
            </View>
          ) : null}

          {photos.length ? (
            <>
              <View style={styles.selectionBar}>
                <Text style={styles.selectionCount}>
                  {selectedCount}/{photos.length} {t("selected")}
                </Text>
                <Pressable
                  style={styles.selectionToggleBtn}
                  onPress={() => void toggleAllSelection(selectedCount < photos.length)}
                >
                  <Text style={styles.selectionToggleText}>
                    {selectedCount < photos.length ? t("Select all") : t("Clear")}
                  </Text>
                </Pressable>
              </View>
              <View style={styles.grid}>
                {photos.map((photo, index) => {
                  const url = projectFileUrl(photo);
                  const photoId = projectFileId(photo);
                  const isSelected = isPhotoSelectedForMail(
                    photoId,
                    folderIncludeInMail,
                    selectionMap
                  );
                  return (
                    <Pressable
                      key={`photo-${photo.id ?? index}`}
                      style={styles.cell}
                      onPress={() => {
                        if (url) setPreview(photo);
                      }}
                    >
                      {url ? (
                        <View
                          style={[
                            styles.thumbWrap,
                            isSelected && styles.thumbWrapSelected,
                          ]}
                        >
                          <Image source={{ uri: url }} style={styles.image} />
                          {photoId != null && photoId !== "" ? (
                            <Pressable
                              style={[
                                styles.thumbSelectBtn,
                                isSelected && styles.thumbSelectBtnActive,
                              ]}
                              hitSlop={6}
                              onPress={() => void togglePhotoSelection(photo)}
                            >
                              <Ionicons
                                name={isSelected ? "checkmark" : "add"}
                                size={14}
                                color={AppColors.white}
                              />
                            </Pressable>
                          ) : null}
                          {canCreate ? (
                            <Pressable
                              style={styles.thumbCropBtn}
                              hitSlop={6}
                              onPress={() => openCropExisting(photo)}
                            >
                              <Ionicons name="crop-outline" size={14} color={AppColors.white} />
                            </Pressable>
                          ) : null}
                        </View>
                      ) : (
                        <View style={styles.fallback}>
                          <Ionicons name="image-outline" size={22} color={AppColors.subtitle} />
                        </View>
                      )}
                      <Text style={styles.caption} numberOfLines={1}>
                        {projectFileLabel(photo, t("Photo"))}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : childFolders.length ? null : (
            <Text style={styles.empty}>{t("No photos")}</Text>
          )}
        </ScrollView>
      )}

      <OptionBottomSheet
        visible={sourceSheet}
        title={t("Choose Camera or Gallery")}
        options={[
          { id: "camera", label: t("Camera (1 photo, crop)") },
          { id: "gallery", label: t("Gallery (multiple)") },
        ]}
        onClose={() => setSourceSheet(false)}
        onConfirm={(option) => {
          setSourceSheet(false);
          if (option.id === "camera" || option.id === "gallery") {
            void addPhotos(option.id);
          }
        }}
      />

      <DocumentPreviewModal
        visible={Boolean(preview)}
        title={preview ? projectFileLabel(preview, t("Photo")) : t("Photo")}
        imageUri={preview ? projectFileUrl(preview) : null}
        downloadUrl={preview ? projectFileUrl(preview) : null}
        onCrop={preview && canCreate ? () => openCropExisting(preview) : undefined}
        onClose={() => setPreview(null)}
      />

      <ImageCropModal
        visible={Boolean(cropTarget)}
        imageUri={cropTarget?.uri}
        fileName={cropTarget?.name}
        saving={savingCrop}
        onCancel={() => {
          if (!savingCrop) setCropTarget(null);
        }}
        onSave={handleSaveCropped}
      />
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
          void confirmDeleteSubFolder();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AppColors.white,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  addRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: "#E0E5EA",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
  },
  actionFlex: {
    flex: 1,
  },
  subFolderBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#E0E5EA",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: "#F8FAFC",
  },
  subFolderBtnText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 13.5,
    color: AppColors.primary,
  },
  breadcrumb: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 12.5,
    color: AppColors.subtitle,
  },
  subFolderCard: {
    borderWidth: 1,
    borderColor: "#E0E5EA",
    borderRadius: 8,
    paddingHorizontal: 12,
    backgroundColor: AppColors.white,
  },
  subFolderRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF1F5",
  },
  subFolderRowLast: {
    borderBottomWidth: 0,
  },
  subFolderMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  subFolderIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 4,
    backgroundColor: "#EAF1FF",
    alignItems: "center",
    justifyContent: "center",
  },
  subFolderTitle: {
    flex: 1,
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.black,
  },
  subFolderMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  subFolderDeleteBtn: {
    padding: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  subFolderCount: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 13,
    color: AppColors.primary,
  },
  addText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.primary,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  cell: {
    width: "30%",
    gap: 6,
  },
  thumbWrap: {
    position: "relative",
    borderRadius: 8,
    borderWidth: 2,
    borderColor: "transparent",
    overflow: "hidden",
  },
  thumbWrapSelected: {
    borderColor: AppColors.primary,
  },
  thumbSelectBtn: {
    position: "absolute",
    top: 6,
    left: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    borderWidth: 1.5,
    borderColor: AppColors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  thumbSelectBtnActive: {
    backgroundColor: AppColors.primary,
    borderColor: AppColors.primary,
  },
  selectionBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  selectionCount: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 13,
    color: AppColors.subtitle,
  },
  selectionToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: "#EEF4FF",
  },
  selectionToggleText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 12.5,
    color: AppColors.primary,
  },
  thumbCropBtn: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(15, 23, 42, 0.72)",
    alignItems: "center",
    justifyContent: "center",
  },
  image: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 8,
    backgroundColor: "#F3F5F8",
  },
  fallback: {
    width: "100%",
    aspectRatio: 1,
    borderRadius: 8,
    backgroundColor: "#F3F5F8",
    alignItems: "center",
    justifyContent: "center",
  },
  caption: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 12,
    color: AppColors.black,
  },
  empty: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 14,
    color: AppColors.subtitle,
    textAlign: "center",
    marginTop: 24,
  },
});
