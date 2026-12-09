import React, { useCallback, useContext, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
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
import ProjectFormWebModal from "../../Components/ProjectFormWebModal";
import { RegisterBackContext } from "../../constants/GoBackContext";
import {
  fetchProjectFormSubmissions,
  fetchProjectFormTypes,
  getSubmissionPdfUrl,
  resolveProjectFormEditUrl,
  type ProjectFormSubmission,
  type ProjectFormType,
} from "../../services/projectFormService";
import { getDropboxDirectLink } from "../../services/eventService";
import { parseApiError } from "../../utils/apiError";
import { useScreenInsets } from "../../utils/screenInsets";
import { AppColors } from "../../utils/theme";
import { FONTS } from "../../utils/FONTS";
import { CONNECTION_UI } from "../../utils/connectionTheme";
import { LIST_CARD_SHADOW } from "../../utils/listScreenStyles";

function firstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function DetailRow({ label, value }: { label: string; value?: string | number | null }) {
  // PROJECTS always renders the row (empty string when missing)
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value == null || value === "" ? "" : String(value)}</Text>
    </View>
  );
}

export default function ProjectFormDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { top, scrollPadding } = useScreenInsets();
  const { setToast } = useContext(RegisterBackContext);
  const params = useLocalSearchParams<{
    projectId?: string;
    submissionId?: string;
    item?: string;
  }>();

  const projectId = firstParam(params.projectId) || "";
  const submissionId = firstParam(params.submissionId) || "";

  const initialItem = useMemo(() => {
    try {
      const raw = firstParam(params.item);
      if (!raw) return null;
      return JSON.parse(raw) as ProjectFormSubmission;
    } catch {
      return null;
    }
  }, [params.item]);

  const [item, setItem] = useState<ProjectFormSubmission | null>(initialItem);
  const [formTypes, setFormTypes] = useState<ProjectFormType[]>([]);
  const [loading, setLoading] = useState(!initialItem);
  const [webUrl, setWebUrl] = useState<string | null>(null);
  const loadedOnce = useRef(Boolean(initialItem));

  const refresh = useCallback(
    async (silent = false) => {
      if (!projectId) return;
      try {
        if (!silent) setLoading(true);
        const [types, forms] = await Promise.all([
          fetchProjectFormTypes(projectId),
          fetchProjectFormSubmissions(projectId),
        ]);
        setFormTypes(types);
        const next =
          forms.find((row) => String(row.id) === String(submissionId)) || null;
        if (next) setItem(next);
        loadedOnce.current = true;
      } catch (error) {
        setToast({
          top: 45,
          text: parseApiError(error, t("Something went wrong")).message,
          type: "error",
          visible: true,
        });
      } finally {
        setLoading(false);
      }
    },
    [projectId, setToast, submissionId, t]
  );

  useFocusEffect(
    useCallback(() => {
      void refresh(loadedOnce.current);
    }, [refresh])
  );

  const title =
    item?.details?.title || item?.form_name || t("Form details");

  // PROJECTS details panel shows photo_link_images as Documents
  const photos = item?.photo_link_images || [];

  /** Same as PROJECTS HandleEditWevView / openFormEdit */
  const openEdit = async () => {
    if (!item || !projectId) return;
    try {
      const url = await resolveProjectFormEditUrl(formTypes, projectId, item);
      if (!url) {
        setToast({
          top: 45,
          text: t("Not Available"),
          type: "error",
          visible: true,
        });
        return;
      }
      setWebUrl(url);
    } catch (error) {
      setToast({
        top: 45,
        text: parseApiError(error, t("Something went wrong")).message,
        type: "error",
        visible: true,
      });
    }
  };

  const openPdf = async () => {
    if (!item) return;
    const pdf = getSubmissionPdfUrl(item);
    if (!pdf) {
      setToast({
        top: 45,
        text: t("PDF not available"),
        type: "error",
        visible: true,
      });
      return;
    }
    try {
      await Linking.openURL(pdf);
    } catch {
      setToast({
        top: 45,
        text: t("Something went wrong"),
        type: "error",
        visible: true,
      });
    }
  };

  const openImage = async (uri?: string) => {
    const link = getDropboxDirectLink(uri || "") || uri;
    if (!link) return;
    try {
      await Linking.openURL(link);
    } catch {
      // ignore
    }
  };

  return (
    <View style={[styles.container, { paddingTop: top }]}>
      <ScreenHeader
        title={String(title)}
        refreshOnPress={() => void refresh()}
        editOnPress={item ? () => void openEdit() : undefined}
      />

      {loading && !item ? (
        <View style={styles.center}>
          <ActivityIndicator color={AppColors.primary} />
        </View>
      ) : !item ? (
        <View style={styles.center}>
          <Text style={styles.empty}>{t("No Forms")}</Text>
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: scrollPadding }]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.heroCard}>
            <View style={styles.heroTop}>
              <View style={styles.idPill}>
                <Text style={styles.idPillText}>#{item.id}</Text>
              </View>
              {item.form_name ? (
                <Text style={styles.formType} numberOfLines={1}>
                  {item.form_name}
                </Text>
              ) : null}
            </View>
            <Text style={styles.heroTitle}>{title}</Text>
            {item.date ? <Text style={styles.heroDate}>{item.date}</Text> : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t("Details")}</Text>
            <DetailRow label={t("FormId")} value={String(item.form_id ?? "")} />
            <DetailRow
              label={t("Title")}
              value={item.details?.title || item.form_name}
            />
            <DetailRow
              label={t("Ins. Type")}
              value={item.details?.inpsection_type}
            />
            <DetailRow
              label={t("Ins. Space")}
              value={item.details?.inpsection_space}
            />
            <DetailRow
              label={t("Inpsection Description")}
              value={item.details?.inspection_description}
            />
            <DetailRow label={t("Date")} value={item.date} />
          </View>

          <View style={styles.actions}>
            <Pressable style={styles.primaryBtn} onPress={() => void openEdit()}>
              <Ionicons name="create-outline" size={18} color={AppColors.white} />
              <Text style={styles.primaryBtnText}>{t("Edit form")}</Text>
            </Pressable>
            {getSubmissionPdfUrl(item) ? (
              <Pressable style={styles.secondaryBtn} onPress={() => void openPdf()}>
                <Ionicons name="document-outline" size={18} color={AppColors.primary} />
                <Text style={styles.secondaryBtnText}>{t("Open PDF")}</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t("Documents")}</Text>
            {photos.length === 0 ? (
              <Text style={styles.emptyDocs}>{t("No Data")}</Text>
            ) : (
              <View style={styles.photoGrid}>
                {photos.map((doc, index) => {
                  const uri =
                    getDropboxDirectLink(String(doc.shared_link || "")) ||
                    String(doc.shared_link || "");
                  return (
                    <Pressable
                      key={`doc-${doc.id ?? index}`}
                      style={styles.photoCell}
                      onPress={() => void openImage(uri)}
                    >
                      {uri ? (
                        <Image source={{ uri }} style={styles.photo} />
                      ) : (
                        <View style={styles.photoFallback}>
                          <Ionicons
                            name="image-outline"
                            size={20}
                            color={AppColors.subtitle}
                          />
                        </View>
                      )}
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        </ScrollView>
      )}

      <ProjectFormWebModal
        visible={Boolean(webUrl)}
        url={webUrl}
        title={item?.form_name || t("Edit form")}
        onClose={() => {
          setWebUrl(null);
          void refresh(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: CONNECTION_UI.pageBackground,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: CONNECTION_UI.screenPadding,
    paddingTop: CONNECTION_UI.listTop,
    gap: 14,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 14,
    color: AppColors.subtitle,
  },
  heroCard: {
    backgroundColor: "#1F3A68",
    borderRadius: 14,
    padding: 18,
    gap: 8,
    ...LIST_CARD_SHADOW,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  idPill: {
    backgroundColor: "rgba(255,255,255,0.16)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  idPillText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 12,
    color: AppColors.white,
  },
  formType: {
    flex: 1,
    fontFamily: FONTS.LexendMedium,
    fontSize: 13,
    color: "rgba(255,255,255,0.82)",
  },
  heroTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 18,
    lineHeight: 24,
    color: AppColors.white,
  },
  heroDate: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    color: "rgba(255,255,255,0.72)",
  },
  card: {
    backgroundColor: AppColors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: CONNECTION_UI.cardBorder,
    padding: 16,
    gap: 12,
    ...LIST_CARD_SHADOW,
  },
  cardTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.black,
    marginBottom: 2,
  },
  detailRow: {
    gap: 4,
  },
  detailLabel: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 12,
    color: AppColors.subtitle,
  },
  detailValue: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.black,
  },
  actions: {
    gap: 10,
  },
  primaryBtn: {
    minHeight: 50,
    borderRadius: 10,
    backgroundColor: AppColors.primary,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  primaryBtnText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.white,
  },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: AppColors.primary,
    backgroundColor: "#F3F7FF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  secondaryBtnText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.primary,
  },
  emptyDocs: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    color: AppColors.subtitle,
  },
  photoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  photoCell: {
    width: 72,
    height: 72,
    borderRadius: 8,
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
});
