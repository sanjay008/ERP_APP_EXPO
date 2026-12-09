import React, { useCallback, useContext, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import ScreenHeader from "../../Components/ScreenHeader";
import ProjectFormWebModal from "../../Components/ProjectFormWebModal";
import { RegisterBackContext } from "../../constants/GoBackContext";
import { useAppData } from "../../context/AppDataContext";
import {
  fetchProjectFormSubmissions,
  fetchProjectFormTypes,
  getSubmissionDetailRows,
  getSubmissionDisplayTitle,
  getSubmissionPdfUrl,
  resolveProjectFormEditUrl,
  sendProjectFormMail,
  type ProjectFormDetailField,
  type ProjectFormSubmission,
  type ProjectFormType,
} from "../../services/projectFormService";
import { parseApiError } from "../../utils/apiError";
import { hasPermission } from "../../utils/permissionFlags";
import { useScreenInsets } from "../../utils/screenInsets";
import { AppColors } from "../../utils/theme";
import { FONTS } from "../../utils/FONTS";
import { CONNECTION_UI } from "../../utils/connectionTheme";
import { LIST_CARD_SHADOW } from "../../utils/listScreenStyles";

function firstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

const DETAIL_LABELS: Record<ProjectFormDetailField, string> = {
  title: "Title",
  project_date: "Project date",
  project_time: "Project time",
  employee_name: "Employee name",
  employee_email: "Employee email",
  project_link: "Project link",
  clutch_link: "Clutch link",
  coupling_covers: "Coupling covers",
  installed_instruction: "Installed instruction",
};

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

export default function ProjectFormDetailScreen() {
  const { t } = useTranslation();
  const { permissions } = useAppData();
  const { top, scrollPadding } = useScreenInsets();
  const { setToast } = useContext(RegisterBackContext);
  const params = useLocalSearchParams<{
    projectId?: string;
    submissionId?: string;
    item?: string;
  }>();

  const projectId = firstParam(params.projectId) || "";
  const submissionId = firstParam(params.submissionId) || "";
  const canSendMail =
    hasPermission(permissions, "project_send_mail_mobile", "create") ||
    hasPermission(permissions, "project_mobile", "update");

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
  const [mailBusy, setMailBusy] = useState(false);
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
    (item ? getSubmissionDisplayTitle(item) : "") || t("Form details");
  const pdfUrl = item ? getSubmissionPdfUrl(item) : "";
  const detailRows = item ? getSubmissionDetailRows(item) : [];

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
    if (!pdfUrl) {
      setToast({
        top: 45,
        text: t("PDF not available"),
        type: "error",
        visible: true,
      });
      return;
    }
    try {
      await Linking.openURL(pdfUrl);
    } catch {
      setToast({
        top: 45,
        text: t("Something went wrong"),
        type: "error",
        visible: true,
      });
    }
  };

  const sendMail = async () => {
    if (!item || !projectId || mailBusy) return;
    try {
      setMailBusy(true);
      const response = await sendProjectFormMail(projectId, item.id);
      setToast({
        top: 45,
        text: response.message || t("Mail sent"),
        type: "success",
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
      setMailBusy(false);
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
            {item.details?.project_date || item.date ? (
              <Text style={styles.heroDate}>
                {item.details?.project_date || item.date}
              </Text>
            ) : null}
          </View>

          <View style={styles.actions}>
            <Pressable style={styles.primaryBtn} onPress={() => void openEdit()}>
              <Ionicons name="create-outline" size={18} color={AppColors.white} />
              <Text style={styles.primaryBtnText}>{t("Edit form")}</Text>
            </Pressable>
            <Pressable
              style={[styles.secondaryBtn, !pdfUrl && styles.btnDisabled]}
              onPress={() => void openPdf()}
              disabled={!pdfUrl}
            >
              <Ionicons
                name="document-outline"
                size={18}
                color={pdfUrl ? AppColors.primary : AppColors.subtitle}
              />
              <Text
                style={[
                  styles.secondaryBtnText,
                  !pdfUrl && styles.secondaryBtnTextDisabled,
                ]}
              >
                {t("Open PDF")}
              </Text>
            </Pressable>
            {canSendMail ? (
              <Pressable
                style={[styles.mailBtn, mailBusy && styles.mailBtnDisabled]}
                onPress={() => void sendMail()}
                disabled={mailBusy}
              >
                {mailBusy ? (
                  <ActivityIndicator color={AppColors.white} />
                ) : (
                  <>
                    <Ionicons name="mail-outline" size={18} color={AppColors.white} />
                    <Text style={styles.mailBtnText}>{t("Send mail")}</Text>
                  </>
                )}
              </Pressable>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t("Details")}</Text>
            {detailRows.length === 0 ? (
              <Text style={styles.emptyDocs}>{t("No Data")}</Text>
            ) : (
              detailRows.map((row) => (
                <DetailRow
                  key={row.key}
                  label={t(DETAIL_LABELS[row.key])}
                  value={row.value}
                />
              ))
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
  btnDisabled: {
    borderColor: "#D5DCE5",
    backgroundColor: "#F5F7FA",
  },
  secondaryBtnText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.primary,
  },
  secondaryBtnTextDisabled: {
    color: AppColors.subtitle,
  },
  mailBtn: {
    minHeight: 50,
    borderRadius: 10,
    backgroundColor: "#E91E8C",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  mailBtnDisabled: {
    opacity: 0.7,
  },
  mailBtnText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.white,
  },
  emptyDocs: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    color: AppColors.subtitle,
  },
});
