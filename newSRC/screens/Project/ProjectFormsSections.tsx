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
import { LinearGradient } from "expo-linear-gradient";
import ProjectFormWebModal from "../../Components/ProjectFormWebModal";
import { RegisterBackContext } from "../../constants/GoBackContext";
import { useAppData } from "../../context/AppDataContext";
import {
  describeMissingFormUrl,
  fetchProjectFormSubmissions,
  fetchProjectFormTypes,
  getFormTypeDisplayName,
  getSubmissionDisplayTitle,
  getSubmissionPdfUrl,
  isFormTypeEnabled,
  resolveProjectFormCreateUrl,
  sendProjectFormMail,
  type ProjectFormSubmission,
  type ProjectFormType,
} from "../../services/projectFormService";
import { isEmptyParsedError, parseApiError } from "../../utils/apiError";
import { hasPermission } from "../../utils/permissionFlags";
import { AppColors } from "../../utils/theme";
import { FONTS } from "../../utils/FONTS";
import { CONNECTION_UI } from "../../utils/connectionTheme";
import { LIST_CARD_SHADOW } from "../../utils/listScreenStyles";

type Props = {
  projectId?: string | number;
};

export default function ProjectFormsSections({ projectId }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const { permissions } = useAppData();
  const { setToast } = useContext(RegisterBackContext);
  const loadedOnce = useRef(false);

  const canRead =
    hasPermission(permissions, "project_mobile", "read") ||
    hasPermission(permissions, "project_mobile", "update");
  const canCreate =
    hasPermission(permissions, "project_mobile", "update") ||
    hasPermission(permissions, "project_mobile", "create");
  const canSendMail =
    hasPermission(permissions, "project_send_mail_mobile", "create") ||
    hasPermission(permissions, "project_mobile", "update");

  const [formTypes, setFormTypes] = useState<ProjectFormType[]>([]);
  const [submissions, setSubmissions] = useState<ProjectFormSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [webUrl, setWebUrl] = useState<string | null>(null);
  const [webTitle, setWebTitle] = useState("");
  const [mailBusyId, setMailBusyId] = useState<string | null>(null);

  const enabledTypes = useMemo(
    () => formTypes.filter(isFormTypeEnabled),
    [formTypes]
  );

  const load = useCallback(
    async (silent = false) => {
      if (projectId == null || projectId === "") return;
      try {
        if (!silent) setLoading(true);
        const [types, forms] = await Promise.all([
          fetchProjectFormTypes(projectId),
          fetchProjectFormSubmissions(projectId),
        ]);
        setFormTypes(types);
        setSubmissions(forms);
        loadedOnce.current = true;
      } catch (error) {
        const parsed = parseApiError(error, t("Something went wrong"));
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
    },
    [projectId, setToast, t]
  );

  useFocusEffect(
    useCallback(() => {
      void load(loadedOnce.current);
    }, [load])
  );

  const openCreate = async (form: ProjectFormType) => {
    if (!projectId) return;
    try {
      const url = await resolveProjectFormCreateUrl(form, projectId);
      if (!url) {
        console.warn("[project-form] create blocked", describeMissingFormUrl(form));
        setToast({
          top: 45,
          text: t("Not Available"),
          type: "error",
          visible: true,
        });
        return;
      }
      setWebTitle(`+ ${getFormTypeDisplayName(form)}`);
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

  const openDetail = (item: ProjectFormSubmission) => {
    if (!projectId) return;
    router.push({
      pathname: "/(app)/projects/form-detail",
      params: {
        projectId: String(projectId),
        submissionId: String(item.id),
        item: JSON.stringify(item),
      },
    });
  };

  const openPdf = async (item: ProjectFormSubmission) => {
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

  /** Direct send — form mail + photos only from Mail-switch ON folders. */
  const sendMail = async (item: ProjectFormSubmission) => {
    if (!projectId || mailBusyId) return;
    const idKey = String(item.id);
    try {
      setMailBusyId(idKey);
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
      setMailBusyId(null);
    }
  };

  if (!canRead) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.sectionTitleRow}>
        <Text style={styles.sectionTitle}>{t("Forms")}</Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{submissions.length}</Text>
        </View>
      </View>

      {canCreate && enabledTypes.length > 0 ? (
        <View style={styles.createRow}>
          {enabledTypes.map((form) => (
            <Pressable
              key={String(form.id)}
              style={styles.createBtnPress}
              onPress={() => void openCreate(form)}
            >
              <LinearGradient
                colors={["#5B8DEF", "#3D6FD8"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.createBtn}
              >
                <Ionicons name="add" size={18} color={AppColors.white} />
                <Text style={styles.createBtnText} numberOfLines={1}>
                  {t(getFormTypeDisplayName(form))}
                </Text>
              </LinearGradient>
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={styles.card}>
        {loading ? (
          <ActivityIndicator color={AppColors.primary} style={styles.loader} />
        ) : submissions.length === 0 ? (
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIcon}>
              <Ionicons name="document-text-outline" size={22} color={AppColors.primary} />
            </View>
            <Text style={styles.emptyTitle}>{t("No Forms")}</Text>
            <Text style={styles.emptyHint}>
              {enabledTypes.length
                ? t("Create a form with the buttons above")
                : t("No form templates available")}
            </Text>
          </View>
        ) : (
          submissions.map((item, index) => {
            const name =
              getSubmissionDisplayTitle(item) || `${t("Form")} #${item.id}`;
            const meta = [
              item.details?.project_date,
              item.details?.employee_name,
              item.date,
            ]
              .filter(Boolean)
              .join(" · ");
            const pdfUrl = getSubmissionPdfUrl(item);
            const sending = mailBusyId === String(item.id);
            return (
              <Pressable
                key={String(item.id)}
                style={[styles.row, index === submissions.length - 1 && styles.rowLast]}
                onPress={() => openDetail(item)}
              >
                <View style={styles.idBox}>
                  <Text style={styles.idText}>{item.id}</Text>
                </View>
                <View style={styles.rowBody}>
                  <Text style={styles.rowTitle} numberOfLines={2}>
                    {name}
                  </Text>
                  {meta ? (
                    <Text style={styles.rowMeta} numberOfLines={1}>
                      {meta}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.rowActions}>
                  <Pressable
                    style={[styles.actionBtn, !pdfUrl && styles.actionBtnDisabled]}
                    hitSlop={8}
                    disabled={!pdfUrl}
                    onPress={(event) => {
                      event.stopPropagation?.();
                      void openPdf(item);
                    }}
                  >
                    <Ionicons
                      name="document-outline"
                      size={18}
                      color={pdfUrl ? AppColors.primary : AppColors.subtitle}
                    />
                  </Pressable>
                  {canSendMail ? (
                    <Pressable
                      style={styles.actionBtn}
                      hitSlop={8}
                      disabled={Boolean(mailBusyId)}
                      onPress={(event) => {
                        event.stopPropagation?.();
                        void sendMail(item);
                      }}
                    >
                      {sending ? (
                        <ActivityIndicator size="small" color="#E91E8C" />
                      ) : (
                        <Ionicons name="mail-outline" size={18} color="#E91E8C" />
                      )}
                    </Pressable>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        )}
      </View>

      <ProjectFormWebModal
        visible={Boolean(webUrl)}
        url={webUrl}
        title={webTitle}
        onClose={() => {
          setWebUrl(null);
          setWebTitle("");
          void load(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginTop: 8,
    marginBottom: CONNECTION_UI.cardGap,
  },
  sectionTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  },
  sectionTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 16,
    color: AppColors.black,
  },
  badge: {
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 8,
    backgroundColor: "#EAF1FF",
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 12,
    color: AppColors.primary,
  },
  createRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 12,
  },
  createBtnPress: {
    flexGrow: 1,
    flexBasis: "46%",
    minWidth: 140,
  },
  createBtn: {
    minHeight: 48,
    borderRadius: 10,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    ...LIST_CARD_SHADOW,
  },
  createBtnText: {
    flexShrink: 1,
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.white,
  },
  card: {
    backgroundColor: AppColors.white,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: CONNECTION_UI.cardBorder,
    overflow: "hidden",
    ...LIST_CARD_SHADOW,
  },
  loader: {
    paddingVertical: 28,
  },
  emptyWrap: {
    alignItems: "center",
    paddingVertical: 28,
    paddingHorizontal: 20,
    gap: 8,
  },
  emptyIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#EAF1FF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.black,
  },
  emptyHint: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    color: AppColors.subtitle,
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#EEF1F5",
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  idBox: {
    minWidth: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: "#EEF3FB",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  idText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 13,
    color: AppColors.primary,
  },
  rowBody: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  rowTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.black,
  },
  rowMeta: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 12,
    color: AppColors.subtitle,
  },
  rowActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  actionBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F3F6FB",
  },
  actionBtnDisabled: {
    opacity: 0.45,
  },
});
