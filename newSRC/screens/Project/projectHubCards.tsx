import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  ProjectActivity,
  ProjectStatus,
  ProjectTask,
  ProjectTicket,
} from "../../services/projectService";
import { AppColors } from "../../utils/theme";
import { FONTS } from "../../utils/FONTS";
import { CONNECTION_UI } from "../../utils/connectionTheme";
import { listScreenStyles } from "../../utils/listScreenStyles";
import { openMapsAddress } from "../../utils/openMaps";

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

function getScheduleStyle(schedule?: string) {
  if (!schedule) {
    return { backgroundColor: "#F3F4F6", color: AppColors.black };
  }
  if (["daily", "monthly", "half_year"].includes(schedule)) {
    return { backgroundColor: "#004700", color: AppColors.white };
  }
  if (schedule === "weekly") {
    return { backgroundColor: "#660066", color: AppColors.white };
  }
  if (["quarterly", "yearly"].includes(schedule)) {
    return { backgroundColor: "#003a66", color: AppColors.white };
  }
  return { backgroundColor: "#F3F4F6", color: AppColors.black };
}

function StatusBadge({ status }: { status?: ProjectStatus }) {
  const { t } = useTranslation();
  if (!status?.status_name) return null;
  return (
    <View style={[styles.badge, { backgroundColor: status.color || AppColors.primary }]}>
      <Text style={styles.badgeText}>{t(status.status_name)}</Text>
    </View>
  );
}

export function ProjectActivityCard({ activity }: { activity: ProjectActivity }) {
  const category = activity.activity_data?.activity_category_data?.activities_category_name;
  const activityName = activity.activity_data?.activity_name;
  const scheduleStyle = getScheduleStyle(activity.working_schedule);
  const days = activity.working_schedule_days?.split(",").filter(Boolean) ?? [];

  return (
    <View style={styles.activityCard}>
      <View style={styles.tagRow}>
        {category ? (
          <View style={styles.grayTag}>
            <Text style={styles.grayTagText}>{category}</Text>
          </View>
        ) : null}
        {activityName ? (
          <View style={styles.grayTag}>
            <Text style={styles.grayTagText}>{activityName}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.tagRow}>
        {activity.working_schedule ? (
          <View style={[styles.scheduleTag, { backgroundColor: scheduleStyle.backgroundColor }]}>
            <Text style={[styles.scheduleTagText, { color: scheduleStyle.color }]}>
              {activity.working_schedule}
            </Text>
          </View>
        ) : null}
        {days.map((day) => (
          <View key={day} style={styles.dayTag}>
            <Text style={styles.dayTagText}>{day.trim() === "2" ? "2X" : day.trim()}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function ProjectTaskCard({ task }: { task: ProjectTask }) {
  return (
    <View style={styles.taskCard}>
      <View style={styles.taskRow}>
        <Text style={styles.taskLabel}>{task.title || "-"}</Text>
        <StatusBadge status={task.task_status_data} />
      </View>
      {task.relatie_data?.display_name ? (
        <Text style={styles.taskMeta}>{task.relatie_data.display_name}</Text>
      ) : null}
      {task.deadline ? (
        <Text style={styles.taskMeta}>{formatDisplayDate(task.deadline)}</Text>
      ) : null}
    </View>
  );
}

export function ProjectTicketCard({
  ticket,
  onPress,
}: {
  ticket: ProjectTicket;
  onPress?: () => void;
}) {
  return (
    <Pressable
      style={styles.ticketCard}
      onPress={onPress}
      disabled={!onPress}
    >
      <View style={styles.ticketTopRow}>
        <View style={styles.ticketIdBox}>
          <Text style={styles.ticketId}>{ticket.id ?? "-"}</Text>
        </View>
        <Text style={styles.ticketTitle} numberOfLines={1}>
          {ticket.ticket_title || ticket.project_name || "-"}
        </Text>
        <StatusBadge status={ticket.ticketstatus} />
      </View>
      {ticket.action_relatie_data?.display_name ? (
        <Text style={styles.ticketMeta}>{ticket.action_relatie_data.display_name}</Text>
      ) : null}
      {ticket.gmaps_working_address ? (
        <Pressable
          onPress={(event) => {
            event.stopPropagation?.();
            openMapsAddress(ticket.gmaps_working_address);
          }}
        >
          <Text style={styles.ticketAddressLink}>{ticket.gmaps_working_address}</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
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
  ticketAddressLink: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    lineHeight: 18,
    color: AppColors.primary,
    textDecorationLine: "underline",
  },
  badge: listScreenStyles.statusBadge,
  badgeText: listScreenStyles.statusBadgeText,
});
