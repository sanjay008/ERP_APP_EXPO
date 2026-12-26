import React, { useCallback, useEffect, useState } from "react";
import {
  BackHandler,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import ScreenHeader from "../../Components/ScreenHeader";
import ApiFeedback from "../../Components/ApiFeedback";
import FallBackImage from "../../Components/FallBackImage";
import { useAppData } from "../../context/AppDataContext";
import { useApiErrorState } from "../../hooks/useApiErrorState";
import { hasPermission } from "../../utils/permissionFlags";
import {
  fetchProjectDetails,
  type ProjectDetail,
} from "../../services/projectService";
import {
  ANDROID_MIN_BOTTOM_INSET,
  useKeyboardHeight,
  useScreenInsets,
} from "../../utils/screenInsets";
import { AppColors } from "../../utils/theme";
import { FONTS } from "../../utils/FONTS";
import { CONNECTION_UI } from "../../utils/connectionTheme";
import { LIST_CARD_SHADOW } from "../../utils/listScreenStyles";
import { isOpenableAddress, openMapsAddress } from "../../utils/openMaps";
import {
  PROJECT_HUB_ROUTES,
  firstRouteParam,
  type ProjectHubSection,
} from "./projectHubRoute";

function formatDisplayDate(dateString?: string) {
  if (!dateString) return "--";
  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const [year, month, day] = dateString.split("-");
  if (!year || !month || !day) return dateString;
  return `${parseInt(day, 10)} ${months[parseInt(month, 10) - 1]} ${year}`;
}

function SectionCard({ children }: { children: React.ReactNode }) {
  return <View style={styles.sectionCard}>{children}</View>;
}

function HubMenuButton({
  title,
  icon,
  onPress,
}: {
  title: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.hubMenuBtn, pressed && styles.hubMenuBtnPressed]}
      onPress={onPress}
    >
      <View style={styles.hubMenuLeft}>
        <Ionicons name={icon} size={20} color={AppColors.white} />
        <Text style={styles.hubMenuText} numberOfLines={1}>
          {title}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={AppColors.white} />
    </Pressable>
  );
}

export default function ProjectDetailsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { permissions } = useAppData();
  const { top, bottom } = useScreenInsets();
  const keyboardHeight = useKeyboardHeight();
  // KASV often ignores content paddingBottom on Android — pad the screen shell instead.
  const safeBottom =
    Platform.OS === "android"
      ? Math.max(bottom, ANDROID_MIN_BOTTOM_INSET)
      : Math.max(bottom, 16);
  const params = useLocalSearchParams<{ id?: string | string[]; color?: string; title?: string }>();
  const projectRouteId = firstRouteParam(params.id);
  const skipNextFocusLoad = React.useRef(true);
  const hubNavLock = React.useRef(false);

  const canReadProjects = hasPermission(permissions, "project_mobile", "read");
  const canUpdateProject = hasPermission(permissions, "project_mobile", "update");
  const canReadTasks = hasPermission(permissions, "tasks_mobile", "read");
  const canReadTickets = hasPermission(permissions, "project_ticket_mobile", "read");
  const canReadDocuments = hasPermission(permissions, "project_documents_mobile", "read");
  const canReadPhotos = hasPermission(permissions, "project_photos_mobile", "read");

  const [data, setData] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const { apiError, clearApiError, captureApiError } = useApiErrorState();

  const loadDetails = useCallback(async (silent = false) => {
    if (!projectRouteId) return;
    try {
      if (!silent) setLoading(true);
      clearApiError();
      const response = await fetchProjectDetails(projectRouteId);
      if (response?.status && Array.isArray(response.data) && response.data[0]) {
        setData(response.data[0]);
      }
    } catch (error) {
      captureApiError(error);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [projectRouteId, clearApiError, captureApiError]);

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  useFocusEffect(
    useCallback(() => {
      hubNavLock.current = false;
      if (skipNextFocusLoad.current) {
        skipNextFocusLoad.current = false;
        return;
      }
      void loadDetails(true);
    }, [loadDetails])
  );

  const headerTitle = data?.project_name || params.title || t("Projects");
  // Website: Project nr = project id (get_project_details). Read-only.
  const projectNr = String(data?.id ?? projectRouteId ?? "").trim() || "--";

  const openHubSection = (section: ProjectHubSection) => {
    const id = String(projectRouteId || data?.id || "").trim();
    if (!id || hubNavLock.current) return;
    hubNavLock.current = true;
    try {
      router.push({
        pathname: PROJECT_HUB_ROUTES[section],
        params: { id, projectId: id },
      });
    } catch {
      hubNavLock.current = false;
    }
  };

  if (!canReadProjects) {
    return <Redirect href="/(app)/(tabs)/menu" />;
  }

  return (
    <View style={[styles.container, { paddingTop: top, paddingBottom: safeBottom }]}>
      <ScreenHeader
        title={headerTitle}
        editOnPress={
          canUpdateProject
            ? () =>
                router.push({
                  pathname: "/(app)/projects/edit",
                  params: { id: String(projectRouteId || data?.id || "") },
                })
            : undefined
        }
      />

      {loading && !data ? (
        <ApiFeedback loading />
      ) : apiError && !data ? (
        <ApiFeedback error={apiError} onRetry={loadDetails} />
      ) : (
        <KeyboardAwareScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: 24 + keyboardHeight },
          ]}
          enableOnAndroid
          enableAutomaticScroll
          extraHeight={Platform.OS === "ios" ? 60 : 140}
          extraScrollHeight={Platform.OS === "ios" ? 120 : 200}
          keyboardShouldPersistTaps="handled"
          keyboardOpeningTime={180}
          showsVerticalScrollIndicator={false}
        >
          <SectionCard>
            <View style={styles.summaryRow}>
              <View style={styles.summaryAvatarFrame}>
                <FallBackImage
                  source={data?.project_image ? { uri: data.project_image } : undefined}
                  style={styles.summaryAvatar}
                  resizeMode="cover"
                />
              </View>
              <View style={styles.summaryMain}>
                <Pressable
                  style={styles.summaryAddressPressable}
                  disabled={!isOpenableAddress(data?.gmaps_working_address)}
                  onPress={() => openMapsAddress(data?.gmaps_working_address)}
                >
                  <Text
                    style={
                      isOpenableAddress(data?.gmaps_working_address)
                        ? styles.summaryAddressLink
                        : styles.summaryAddress
                    }
                  >
                    {data?.gmaps_working_address || "--"}
                  </Text>
                </Pressable>
                <Text style={styles.summaryBudget}>
                  {data?.budject != null && String(data.budject).trim() !== ""
                    ? `${data?.budject_currency_data?.symbol || ""}${data.budject}`
                    : "--"}
                </Text>
              </View>
            </View>

            <View style={styles.summaryFooter}>
              <View style={styles.labelWrap}>
                {/* Client: Project nr sits left of date (where empty -- was). */}
                <Text style={styles.summaryProjectNr}>
                  {t("Project nr")}: {projectNr}
                </Text>
                {data?.project_labels_data_api?.length
                  ? data.project_labels_data_api.map((label, index) => (
                      <View
                        key={`${label.labels}-${index}`}
                        style={[
                          styles.labelChip,
                          { backgroundColor: label.color_code || "#E7F7E8" },
                        ]}
                      >
                        <Text style={styles.labelChipText}>{label.labels || "--"}</Text>
                      </View>
                    ))
                  : null}
              </View>
              <Text style={styles.summaryDate}>{formatDisplayDate(data?.deadline)}</Text>
            </View>
          </SectionCard>

          <View style={styles.hubMenu}>
            {/* 1. Project Contacts */}
            <HubMenuButton
              title={t("Project Contacts")}
              icon="people-outline"
              onPress={() => openHubSection("contacts")}
            />

            {/* 2. Project Documents */}
            {canReadDocuments ? (
              <HubMenuButton
                title={t("Project Documents")}
                icon="document-text-outline"
                onPress={() => openHubSection("documents")}
              />
            ) : null}

            {/* 3. Project Photo's */}
            {canReadPhotos ? (
              <HubMenuButton
                title={t("Project Photo's")}
                icon="images-outline"
                onPress={() => openHubSection("photos")}
              />
            ) : null}

            {/* 4. Project Forms */}
            <HubMenuButton
              title={t("Project Forms")}
              icon="clipboard-outline"
              onPress={() => openHubSection("forms")}
            />

            {/* 5. Tasks (when present) */}
            {canReadTasks && data?.task_data?.length ? (
              <HubMenuButton
                title={t("Tasks")}
                icon="checkbox-outline"
                onPress={() => openHubSection("tasks")}
              />
            ) : null}

            {/* 6. Tickets (when present) */}
            {canReadTickets && data?.ticket_data?.length ? (
              <HubMenuButton
                title={t("Ticket")}
                icon="pricetag-outline"
                onPress={() => openHubSection("tickets")}
              />
            ) : null}

            {/* 7. Activity (when present) */}
            {data?.project_activity?.length ? (
              <HubMenuButton
                title={t("Project Activity")}
                icon="time-outline"
                onPress={() => openHubSection("activity")}
              />
            ) : null}
          </View>

          <View style={styles.bottomSpacer} />
        </KeyboardAwareScrollView>
      )}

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
    backgroundColor: CONNECTION_UI.pageBackground,
  },
  content: {
    paddingHorizontal: CONNECTION_UI.screenPadding,
    paddingTop: CONNECTION_UI.listTop,
  },
  bottomSpacer: {
    height: 24,
  },
  hubMenu: {
    marginTop: 14,
    gap: 10,
  },
  hubMenuBtn: {
    minHeight: 52,
    borderRadius: 8,
    backgroundColor: "#7E3AF2",
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  hubMenuBtnPressed: {
    opacity: 0.88,
  },
  hubMenuLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingRight: 12,
  },
  hubMenuText: {
    flex: 1,
    color: AppColors.white,
    fontSize: 15,
    fontFamily: FONTS.LexendSemiBold,
  },
  collapsibleBody: {
    paddingTop: 8,
    paddingBottom: 4,
  },
  sendMailBtn: {
    marginTop: 8,
    marginBottom: CONNECTION_UI.cardGap,
    backgroundColor: AppColors.primary,
    borderRadius: 7,
    minHeight: 48,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  sendMailBtnDisabled: {
    opacity: 0.85,
  },
  sendMailIcon: {
    width: 18,
    height: 18,
    tintColor: AppColors.white,
  },
  sendMailBtnText: {
    color: AppColors.white,
    fontSize: 15,
    fontFamily: FONTS.LexendSemiBold,
  },
  loaderWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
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
  sectionAddBtn: {
    width: 28,
    height: 28,
    borderRadius: 4,
    backgroundColor: AppColors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionAddIcon: {
    width: 14,
    height: 14,
    tintColor: AppColors.white,
  },
  sectionCard: {
    backgroundColor: AppColors.white,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: CONNECTION_UI.cardBorder,
    padding: CONNECTION_UI.cardPadding,
    marginBottom: CONNECTION_UI.cardGap,
    ...LIST_CARD_SHADOW,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  summaryAvatarFrame: {
    width: 56,
    height: 56,
    borderRadius: CONNECTION_UI.radiusAvatar,
    overflow: "hidden",
    backgroundColor: CONNECTION_UI.surface,
  },
  summaryAvatar: {
    width: "100%",
    height: "100%",
  },
  summaryMain: {
    flex: 1,
    gap: 8,
  },
  summaryBudget: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.black,
  },
  summaryProjectNr: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 13,
    color: AppColors.black,
  },
  summaryAddress: {
    flex: 1,
    fontFamily: FONTS.LexendRegular,
    fontSize: 14,
    lineHeight: 20,
    color: AppColors.black,
  },
  summaryAddressPressable: {
    flex: 1,
  },
  summaryAddressLink: {
    flex: 1,
    fontFamily: FONTS.LexendRegular,
    fontSize: 14,
    lineHeight: 20,
    color: AppColors.primary,
    textDecorationLine: "underline",
  },
  summaryFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 14,
    gap: 12,
  },
  labelWrap: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  labelChip: {
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  labelChipText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 12,
    color: AppColors.black,
  },
  summaryDate: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    color: AppColors.subtitle,
  },
  emptyMeta: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 14,
    color: AppColors.subtitle,
  },
  personRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF1F5",
  },
  personAvatarFrame: {
    width: 48,
    height: 48,
    borderRadius: CONNECTION_UI.radiusAvatar,
    overflow: "hidden",
    backgroundColor: CONNECTION_UI.surface,
  },
  personAvatar: {
    width: "100%",
    height: "100%",
  },
  personText: {
    flex: 1,
    gap: 4,
  },
  personName: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.black,
  },
  personPhone: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    color: AppColors.subtitle,
  },
  activityCard: {
    borderWidth: 1,
    borderColor: CONNECTION_UI.borderCard,
    borderRadius: 7,
    padding: 12,
    marginBottom: 10,
    gap: 10,
  },
  tagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  grayTag: {
    backgroundColor: "#EEF1F5",
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  grayTagText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 12,
    color: AppColors.black,
  },
  scheduleTag: {
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  scheduleTagText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 12,
  },
  dayTag: {
    backgroundColor: "#F3F4F6",
    borderRadius: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  dayTagText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 12,
    color: AppColors.black,
  },
  taskCard: {
    borderWidth: 1,
    borderColor: CONNECTION_UI.borderCard,
    borderRadius: 7,
    padding: 12,
    marginBottom: 10,
    gap: 6,
  },
  taskRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  taskLabel: {
    flex: 1,
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.black,
  },
  taskMeta: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    color: AppColors.subtitle,
  },
  ticketCard: {
    borderWidth: 1,
    borderColor: CONNECTION_UI.borderCard,
    borderRadius: 7,
    padding: 12,
    marginBottom: 10,
    gap: 6,
  },
  ticketTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  ticketIdBox: {
    minWidth: 42,
    height: 34,
    borderRadius: 4,
    backgroundColor: "#EEF1F5",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  ticketId: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.black,
  },
  ticketTitle: {
    flex: 1,
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.black,
  },
  ticketMeta: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    color: AppColors.subtitle,
  },
  ticketAddress: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    lineHeight: 18,
    color: AppColors.subtitle,
  },
  ticketAddressLink: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    lineHeight: 18,
    color: AppColors.primary,
    textDecorationLine: "underline",
  },
});
