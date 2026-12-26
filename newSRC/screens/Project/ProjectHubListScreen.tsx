import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../../Components/ScreenHeader";
import ApiFeedback from "../../Components/ApiFeedback";
import { useAppData } from "../../context/AppDataContext";
import { useApiErrorState } from "../../hooks/useApiErrorState";
import { hasPermission } from "../../utils/permissionFlags";
import {
  fetchProjectDetails,
  type ProjectActivity,
  type ProjectDetail,
  type ProjectTask,
  type ProjectTicket,
} from "../../services/projectService";
import { useScreenInsets } from "../../utils/screenInsets";
import { AppColors } from "../../utils/theme";
import { FONTS } from "../../utils/FONTS";
import { CONNECTION_UI } from "../../utils/connectionTheme";
import { LIST_CARD_SHADOW } from "../../utils/listScreenStyles";
import {
  ProjectActivityCard,
  ProjectTaskCard,
  ProjectTicketCard,
} from "./projectHubCards";
import { firstRouteParam, goBackFromProjectHub } from "./projectHubRoute";

export type ProjectHubListSection = "tasks" | "tickets" | "activity";

function asArray<T>(value: T[] | undefined) {
  return Array.isArray(value) ? value : [];
}

export default function ProjectHubListScreen({
  section,
}: {
  section: ProjectHubListSection;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const { permissions } = useAppData();
  const { top, scrollPadding } = useScreenInsets();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const projectId = firstRouteParam(params.id);
  const skipNextFocusLoad = React.useRef(true);

  const canReadProjects = hasPermission(permissions, "project_mobile", "read");
  const canReadTasks = hasPermission(permissions, "tasks_mobile", "read");
  const canReadTickets = hasPermission(permissions, "project_ticket_mobile", "read");

  const [data, setData] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const { apiError, clearApiError, captureApiError } = useApiErrorState();

  const loadDetails = useCallback(
    async (silent = false) => {
      if (!projectId) {
        setLoading(false);
        captureApiError(new Error(t("Something went wrong")));
        return;
      }
      try {
        if (!silent) setLoading(true);
        clearApiError();
        const response = await fetchProjectDetails(projectId);
        const next = Array.isArray(response?.data) ? response.data[0] : null;
        if (response?.status && next) {
          setData(next);
        } else if (!silent) {
          captureApiError(new Error(t("Something went wrong")));
        }
      } catch (error) {
        captureApiError(error);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [projectId, clearApiError, captureApiError, t]
  );

  useEffect(() => {
    void loadDetails();
  }, [loadDetails]);

  useFocusEffect(
    useCallback(() => {
      if (skipNextFocusLoad.current) {
        skipNextFocusLoad.current = false;
        return;
      }
      void loadDetails(true);
    }, [loadDetails])
  );

  if (!canReadProjects) {
    return <Redirect href="/(app)/(tabs)/menu" />;
  }
  if (section === "tasks" && !canReadTasks) {
    return <Redirect href="/(app)/(tabs)/menu" />;
  }
  if (section === "tickets" && !canReadTickets) {
    return <Redirect href="/(app)/(tabs)/menu" />;
  }

  const title =
    section === "tasks"
      ? t("Tasks")
      : section === "tickets"
        ? t("Ticket")
        : t("Project Activity");

  const tasks = asArray<ProjectTask>(data?.task_data);
  const tickets = asArray<ProjectTicket>(data?.ticket_data);
  const activities = asArray<ProjectActivity>(data?.project_activity);

  return (
    <View style={[styles.container, { paddingTop: top }]}>
      <ScreenHeader
        title={title}
        onBack={() => goBackFromProjectHub(router, projectId)}
      />

      {loading && !data ? (
        <ApiFeedback loading />
      ) : apiError && !data ? (
        <ApiFeedback error={apiError} onRetry={loadDetails} />
      ) : (
        <KeyboardAwareScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.content, { paddingBottom: scrollPadding }]}
          enableOnAndroid
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.sectionCard}>
            {section === "tasks" ? (
              tasks.length ? (
                tasks.map((task, index) => (
                  <ProjectTaskCard key={`task-${index}`} task={task} />
                ))
              ) : (
                <Text style={styles.emptyMeta}>--</Text>
              )
            ) : null}

            {section === "tickets" ? (
              tickets.length ? (
                tickets.map((ticket, index) => (
                  <ProjectTicketCard
                    key={`ticket-${ticket.id ?? index}`}
                    ticket={ticket}
                    onPress={
                      ticket.id != null
                        ? () =>
                            router.push({
                              pathname: "/(app)/tickets/[id]",
                              params: {
                                id: String(ticket.id),
                                item: JSON.stringify(ticket),
                              },
                            })
                        : undefined
                    }
                  />
                ))
              ) : (
                <Text style={styles.emptyMeta}>--</Text>
              )
            ) : null}

            {section === "activity" ? (
              activities.length ? (
                activities.map((activity, index) => (
                  <ProjectActivityCard key={`activity-${index}`} activity={activity} />
                ))
              ) : (
                <Text style={styles.emptyMeta}>--</Text>
              )
            ) : null}
          </View>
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
  sectionCard: {
    backgroundColor: AppColors.white,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: CONNECTION_UI.cardBorder,
    padding: CONNECTION_UI.cardPadding,
    marginBottom: CONNECTION_UI.cardGap,
    ...LIST_CARD_SHADOW,
  },
  emptyMeta: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 14,
    color: AppColors.subtitle,
  },
});
