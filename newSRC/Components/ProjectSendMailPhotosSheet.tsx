import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import SearchBox from "./SearchBox";
import SimpleBox from "./SimpleBox";
import FallBackImage from "./FallBackImage";
import {
  folderIncludeMap,
  projectFileId,
  projectFolderName,
  type ProjectFileItem,
  type ProjectFilesData,
} from "../services/projectService";
import { projectFileLabel, projectFileUrl } from "../screens/Project/ProjectFilesSections";
import {
  getPhotoMailSelection,
  isPhotoSelectedForMail,
  type PhotoMailSelectionMap,
} from "../utils/projectPhotoSelection";
import { useScreenInsets } from "../utils/screenInsets";
import { AppColors } from "../utils/theme";
import { FONTS } from "../utils/FONTS";
import { Images } from "../utils/Images";
import { Colors } from "../utils/colors";

type PhotoGroup = {
  folderName: string;
  includeInMail: boolean;
  photos: ProjectFileItem[];
};

type Props = {
  visible: boolean;
  projectId?: string | number | null;
  files: ProjectFilesData | null;
  loading?: boolean;
  sending?: boolean;
  onClose: () => void;
  onSend: (photoIds: Array<string | number>) => void;
};

function Checkbox({ selected }: { selected: boolean }) {
  return (
    <View style={[styles.checkbox, selected && styles.checkboxSelected]}>
      {selected ? <Text style={styles.checkMark}>✓</Text> : null}
    </View>
  );
}

export default function ProjectSendMailPhotosSheet({
  visible,
  projectId,
  files,
  loading = false,
  sending = false,
  onClose,
  onSend,
}: Props) {
  const { t } = useTranslation();
  const { footerPadding } = useScreenInsets();
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Array<string | number>>([]);
  const [selectionMap, setSelectionMap] = useState<PhotoMailSelectionMap>({});

  useEffect(() => {
    let active = true;
    if (!visible || projectId == null || projectId === "") {
      setSelectionMap({});
      return;
    }
    void getPhotoMailSelection(projectId).then((saved) => {
      if (active) setSelectionMap(saved);
    });
    return () => {
      active = false;
    };
  }, [visible, projectId]);

  // Include folders that are Green (all) or Orange (some photos selected at image level).
  const groups = useMemo<PhotoGroup[]>(() => {
    if (!files) return [];
    const includeByFolder = folderIncludeMap(files);
    const map = new Map<string, ProjectFileItem[]>();

    (Array.isArray(files.photos) ? files.photos : []).forEach((photo) => {
      const name = projectFolderName(photo) || t("Photos");
      const folderIncluded = includeByFolder[name] === true;
      const photoSelected = isPhotoSelectedForMail(
        projectFileId(photo),
        folderIncluded,
        selectionMap
      );
      if (!folderIncluded && !photoSelected) return;
      const list = map.get(name) ?? [];
      list.push(photo);
      map.set(name, list);
    });

    return Array.from(map.entries()).map(([folderName, photos]) => ({
      folderName,
      includeInMail: true,
      photos,
    }));
  }, [files, selectionMap, t]);

  useEffect(() => {
    if (!visible || !files) return;
    setSearch("");
    const includeByFolder = folderIncludeMap(files);
    const preselected = groups
      .flatMap((group) => group.photos)
      .filter((photo) => {
        const name = projectFolderName(photo) || t("Photos");
        return isPhotoSelectedForMail(
          projectFileId(photo),
          includeByFolder[name] === true,
          selectionMap
        );
      })
      .map((photo) => projectFileId(photo))
      .filter((id): id is string | number => id != null && id !== "");
    setSelectedIds(preselected);
  }, [visible, files, groups, selectionMap, t]);

  const filteredGroups = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return groups;
    return groups
      .map((group) => ({
        ...group,
        photos: group.photos.filter((photo) => {
          const label = projectFileLabel(photo, t("Photo")).toLowerCase();
          return label.includes(query) || group.folderName.toLowerCase().includes(query);
        }),
      }))
      .filter((group) => group.photos.length > 0);
  }, [groups, search, t]);

  const isSelected = (id: string | number) =>
    selectedIds.some((item) => String(item) === String(id));

  const togglePhoto = (id: string | number) => {
    setSelectedIds((prev) => {
      const exists = prev.some((item) => String(item) === String(id));
      if (exists) return prev.filter((item) => String(item) !== String(id));
      return [...prev, id];
    });
  };

  const toggleFolder = (group: PhotoGroup) => {
    const ids = group.photos
      .map((photo) => projectFileId(photo))
      .filter((id): id is string | number => id != null && id !== "");
    if (!ids.length) return;

    const allSelected = ids.every((id) => isSelected(id));
    setSelectedIds((prev) => {
      if (allSelected) {
        return prev.filter((id) => !ids.some((item) => String(item) === String(id)));
      }
      const next = [...prev];
      ids.forEach((id) => {
        if (!next.some((item) => String(item) === String(id))) next.push(id);
      });
      return next;
    });
  };

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: footerPadding }]}>
          <View style={styles.header}>
            <Text style={styles.title}>{t("Select photos")}</Text>
            <SimpleBox
              Icon={Images.CloseIcon}
              onPress={onClose}
              style={styles.closeBtn}
              IconStyle={{ width: 14, height: 14, tintColor: Colors.white }}
            />
          </View>

          <SearchBox
            value={search}
            onChangeText={setSearch}
            placeholder={t("Search")}
            onClear={() => setSearch("")}
            containerStyle={styles.searchBox}
          />

          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator color={AppColors.primary} />
            </View>
          ) : (
            <FlatList
              data={filteredGroups}
              keyExtractor={(item) => item.folderName}
              style={styles.list}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <View style={styles.center}>
                  <Text style={styles.emptyText}>{t("No photos")}</Text>
                </View>
              }
              renderItem={({ item: group }) => {
                const ids = group.photos
                  .map((photo) => projectFileId(photo))
                  .filter((id): id is string | number => id != null && id !== "");
                const selectedCount = ids.filter((id) => isSelected(id)).length;
                const allSelected = ids.length > 0 && selectedCount === ids.length;

                return (
                  <View style={styles.group}>
                    <Pressable style={styles.folderHeader} onPress={() => toggleFolder(group)}>
                      <Checkbox selected={allSelected} />
                      <Ionicons name="folder" size={16} color={AppColors.primary} />
                      <Text style={styles.folderTitle} numberOfLines={1}>
                        {group.folderName}
                      </Text>
                      <Text style={styles.folderMeta}>
                        {selectedCount}/{ids.length}
                      </Text>
                    </Pressable>

                    {group.photos.map((photo, index) => {
                      const id = projectFileId(photo);
                      if (id == null || id === "") return null;
                      const selected = isSelected(id);
                      const url = projectFileUrl(photo);
                      return (
                        <Pressable
                          key={`photo-${id}-${index}`}
                          style={[styles.photoRow, selected && styles.photoRowSelected]}
                          onPress={() => togglePhoto(id)}
                        >
                          <Checkbox selected={selected} />
                          <View style={styles.thumb}>
                            {url ? (
                              <FallBackImage
                                source={{ uri: url }}
                                style={styles.thumbImage}
                                resizeMode="cover"
                              />
                            ) : (
                              <Ionicons name="image-outline" size={18} color={AppColors.subtitle} />
                            )}
                          </View>
                          <Text style={styles.photoLabel} numberOfLines={2}>
                            {projectFileLabel(photo, t("Photo"))}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                );
              }}
            />
          )}

          <Pressable
            style={[
              styles.sendBtn,
              (sending || selectedIds.length === 0) && styles.sendBtnDisabled,
            ]}
            disabled={sending || selectedIds.length === 0}
            onPress={() => onSend(selectedIds)}
          >
            {sending ? (
              <ActivityIndicator color={Colors.white} />
            ) : (
              <Text style={styles.sendBtnText}>{t("Send")}</Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  sheet: {
    maxHeight: "88%",
    backgroundColor: Colors.white,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontFamily: FONTS.OutfitSemiBold,
    color: Colors.black,
  },
  closeBtn: {
    width: 36,
    height: 36,
    backgroundColor: Colors.dicline,
    borderColor: Colors.dicline,
  },
  searchBox: {
    minHeight: 46,
    marginBottom: 10,
  },
  list: {
    maxHeight: 420,
  },
  listContent: {
    paddingBottom: 8,
    gap: 10,
  },
  center: {
    paddingVertical: 28,
    alignItems: "center",
  },
  emptyText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 14,
    color: AppColors.subtitle,
  },
  group: {
    borderWidth: 1,
    borderColor: "#EEF1F5",
    borderRadius: 8,
    overflow: "hidden",
    marginBottom: 10,
  },
  folderHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: "#F5F8FC",
  },
  folderTitle: {
    flex: 1,
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.black,
  },
  folderMeta: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 12,
    color: AppColors.subtitle,
  },
  photoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#EEF1F5",
  },
  photoRowSelected: {
    backgroundColor: Colors.lightprimary1,
  },
  thumb: {
    width: 40,
    height: 40,
    borderRadius: 4,
    backgroundColor: "#EEF1F5",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  thumbImage: {
    width: "100%",
    height: "100%",
  },
  photoLabel: {
    flex: 1,
    fontFamily: FONTS.LexendMedium,
    fontSize: 13,
    color: AppColors.black,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: Colors.SearchBorder,
    backgroundColor: Colors.white,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxSelected: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primary,
  },
  checkMark: {
    color: Colors.white,
    fontSize: 11,
    fontFamily: FONTS.OutfitBold,
    lineHeight: 12,
  },
  sendBtn: {
    marginTop: 10,
    backgroundColor: Colors.primary,
    borderRadius: 7,
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnDisabled: {
    opacity: 0.7,
  },
  sendBtnText: {
    color: Colors.white,
    fontSize: 16,
    fontFamily: FONTS.OutfitSemiBold,
  },
});
