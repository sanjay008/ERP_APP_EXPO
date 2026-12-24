import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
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
import CollapsibleSection from "../../Components/CollapsibleSection";
import ApiFeedback from "../../Components/ApiFeedback";
import FallBackImage from "../../Components/FallBackImage";
import SelectionBottomSheet, { type SheetOption } from "../../Components/SelectionBottomSheet";
import ProjectSendMailPhotosSheet from "../../Components/ProjectSendMailPhotosSheet";
import { RegisterBackContext } from "../../constants/GoBackContext";
import { useAppData } from "../../context/AppDataContext";
import { useApiErrorState } from "../../hooks/useApiErrorState";
import { hasPermission } from "../../utils/permissionFlags";
import { resolveSelectedMailPhotoIds } from "../../utils/projectPhotoSelection";
import {
  addProjectRelation,
  fetchProjectDetails,
  fetchProjectFiles,
  fetchProjectRelationOptions,
  projectPersonId,
  sendProjectMail,
  type ProjectActivity,
  type ProjectDetail,
  type ProjectFilesData,
  type ProjectMailAttachmentMode,
  type ProjectPerson,
  type ProjectRelationRecord,
  type ProjectRelationType,
  type ProjectStatus,
  type ProjectTask,
  type ProjectTicket,
} from "../../services/projectService";
import { parseApiError } from "../../utils/apiError";
import {
  ANDROID_MIN_BOTTOM_INSET,
  useKeyboardHeight,
  useScreenInsets,
} from "../../utils/screenInsets";
import { AppColors } from "../../utils/theme";
import { FONTS } from "../../utils/FONTS";
import { CONNECTION_UI } from "../../utils/connectionTheme";
import { LIST_CARD_SHADOW, listScreenStyles } from "../../utils/listScreenStyles";
import { isOpenableAddress, openMapsAddress } from "../../utils/openMaps";
import { Images } from "../../utils/Images";
import ProjectFilesSections from "./ProjectFilesSections";
import ProjectFormsSections from "./ProjectFormsSections";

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

function SectionTitle({ title, onAdd }: { title: string; onAdd?: () => void }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {onAdd ? (
        <Pressable onPress={onAdd} hitSlop={8} style={styles.sectionAddBtn}>
          <FallBackImage source={Images.plusIcon} style={styles.sectionAddIcon} resizeMode="contain" />
        </Pressable>
      ) : null}
    </View>
  );
}

function SectionCard({ children }: { children: React.ReactNode }) {
  return <View style={styles.sectionCard}>{children}</View>;
}

function PersonRow({ person }: { person: ProjectPerson }) {
  return (
    <View style={styles.personRow}>
      <View style={styles.personAvatarFrame}>
        <FallBackImage
          source={person.profile_img ? { uri: person.profile_img } : undefined}
          style={styles.personAvatar}
          resizeMode="cover"
        />
      </View>
      <View style={styles.personText}>
        <Text style={styles.personName}>{person.display_name || "-"}</Text>
        <Text style={styles.personPhone}>{person.telefoon || "-"}</Text>
      </View>
    </View>
  );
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

function ActivityCard({ activity }: { activity: ProjectActivity }) {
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

function TaskCard({ task }: { task: ProjectTask }) {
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

function TicketCard({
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
  const { setToast } = useContext(RegisterBackContext);
  const params = useLocalSearchParams<{ id: string; color?: string; title?: string }>();
  const skipNextFocusLoad = React.useRef(true);

  const canReadProjects = hasPermission(permissions, "project_mobile", "read");
  const canUpdateProject = hasPermission(permissions, "project_mobile", "update");
  const canReadTasks = hasPermission(permissions, "tasks_mobile", "read");
  const canReadTickets = hasPermission(permissions, "project_ticket_mobile", "read");
  const canReadDocuments = hasPermission(permissions, "project_documents_mobile", "read");
  const canReadPhotos = hasPermission(permissions, "project_photos_mobile", "read");
  const canSendMail =
    hasPermission(permissions, "project_send_mail_mobile", "create") || canUpdateProject;

  type ProjectSection =
    | "contacts"
    | "documents"
    | "photos"
    | "forms"
    | "tasks"
    | "tickets"
    | "activity";
  const [openSection, setOpenSection] = useState<ProjectSection | null>(null);

  const [data, setData] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [optionType, setOptionType] = useState<ProjectRelationType | null>(null);
  const [optionRecords, setOptionRecords] = useState<ProjectRelationRecord[]>([]);
  const [optionsBusy, setOptionsBusy] = useState(false);
  const [mailContactSheetVisible, setMailContactSheetVisible] = useState(false);
  const [mailPhotosSheetVisible, setMailPhotosSheetVisible] = useState(false);
  const [mailContactId, setMailContactId] = useState<string | number | null>(null);
  const [mailFiles, setMailFiles] = useState<ProjectFilesData | null>(null);
  const [mailBusy, setMailBusy] = useState(false);
  const [mailAttachmentMode, setMailAttachmentMode] = useState<ProjectMailAttachmentMode>("pdf");
  const { apiError, clearApiError, captureApiError } = useApiErrorState();

  const loadDetails = useCallback(async (silent = false) => {
    if (!params.id) return;
    try {
      if (!silent) setLoading(true);
      clearApiError();
      const response = await fetchProjectDetails(params.id);
      if (response?.status && Array.isArray(response.data) && response.data[0]) {
        setData(response.data[0]);
      }
    } catch (error) {
      captureApiError(error);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [params.id, clearApiError, captureApiError]);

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

  const openRelationOptions = async (type: ProjectRelationType) => {
    if (!params.id || optionsBusy) return;
    try {
      setOptionsBusy(true);
      const records = await fetchProjectRelationOptions(params.id, type);
      setOptionRecords(records);
      setOptionType(type);
    } catch (error) {
      setToast({
        top: 45,
        text: parseApiError(error, t("Something went wrong")).message,
        type: "error",
        visible: true,
      });
    } finally {
      setOptionsBusy(false);
    }
  };

  const addRelation = async (record: ProjectRelationRecord) => {
    if (!params.id || !optionType) return;
    const type = optionType;
    setOptionType(null);
    try {
      await addProjectRelation(params.id, type, record.id);
      await loadDetails(true);
    } catch (error) {
      setToast({
        top: 45,
        text: parseApiError(error, t("Something went wrong")).message,
        type: "error",
        visible: true,
      });
    }
  };

  const optionSheetOptions: SheetOption[] = optionRecords.map((item) => ({
    id: item.id,
    label: item.name,
    raw: item,
  }));

  const mailContactOptions: SheetOption[] = useMemo(
    () =>
      (data?.connected_relaties ?? [])
        .map((person) => {
          const id = projectPersonId(person);
          if (id == null || id === "") return null;
          return {
            id,
            label: person.display_name || String(id),
            raw: person,
          };
        })
        .filter((item): item is SheetOption => item != null),
    [data?.connected_relaties]
  );

  const openSendMail = (mode: ProjectMailAttachmentMode = "pdf") => {
    if (mailBusy) return;
    setMailAttachmentMode(mode);
    if (!mailContactOptions.length) {
      setToast({
        top: 45,
        text: t("No contact available"),
        type: "error",
        visible: true,
      });
      return;
    }
    setMailContactId(null);
    setMailFiles(null);
    setMailPhotosSheetVisible(false);
    setMailContactSheetVisible(true);
  };

  const openMailPhotos = async (contactId: string | number) => {
    if (!params.id) return;
    try {
      setMailBusy(true);
      setMailContactId(contactId);
      // Fresh files so latest folder & image-level selections are used.
      const files = await fetchProjectFiles(params.id);
      const mailPhotoIds = await resolveSelectedMailPhotoIds(params.id, files);
      if (!mailPhotoIds.length) {
        setToast({
          top: 45,
          text: t("Select at least one photo."),
          type: "error",
          visible: true,
        });
        setMailContactId(null);
        setMailFiles(null);
        return;
      }
      setMailFiles(files);
      setMailPhotosSheetVisible(true);
    } catch (error) {
      setMailContactId(null);
      setMailFiles(null);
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

  const submitSendMail = async (
    contactId: string | number,
    photoIds: Array<string | number>
  ) => {
    if (!params.id || mailBusy) return;
    if (!photoIds.length) {
      setToast({
        top: 45,
        text: t("Select at least one photo"),
        type: "error",
        visible: true,
      });
      return;
    }
    try {
      setMailBusy(true);
      const response = await sendProjectMail(params.id, contactId, photoIds, {
        attachmentMode: mailAttachmentMode,
      });
      setToast({
        top: 45,
        text: response.message || t("Mail sent"),
        type: "success",
        visible: true,
      });
      setMailPhotosSheetVisible(false);
      setMailContactId(null);
      setMailFiles(null);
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

  // Both send-mail buttons share the same styling/flow; only the attachment mode differs.
  // Spinner shows only on the button that started the send.
  const renderSendMailButton = (mode: ProjectMailAttachmentMode, label: string) => {
    const isActive = mailBusy && mailAttachmentMode === mode;
    return (
      <Pressable
        key={`send-mail-${mode}`}
        style={[styles.sendMailBtn, mailBusy && styles.sendMailBtnDisabled]}
        onPress={() => openSendMail(mode)}
        disabled={mailBusy}
      >
        {isActive ? (
          <ActivityIndicator color={AppColors.white} />
        ) : (
          <>
            <FallBackImage
              source={Images.ConnectionMail}
              style={styles.sendMailIcon}
              resizeMode="contain"
            />
            <Text style={styles.sendMailBtnText}>{label}</Text>
          </>
        )}
      </Pressable>
    );
  };

  const headerTitle = data?.project_name || params.title || t("Projects");
  // Website: Project nr = project id (get_project_details). Read-only.
  const projectNr = String(data?.id ?? params.id ?? "").trim() || "--";

  const toggleSection = (key: ProjectSection) => {
    setOpenSection((prev) => (prev === key ? null : key));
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
                  params: { id: String(params.id || data?.id || "") },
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
            <CollapsibleSection
              title={t("Project Contacts")}
              icon="people-outline"
              expanded={openSection === "contacts"}
              onToggle={() => toggleSection("contacts")}
            >
              <SectionTitle
                title={t("Owner")}
                onAdd={canUpdateProject ? () => void openRelationOptions("owner") : undefined}
              />
              <SectionCard>
                {data?.relaties_owners?.length ? (
                  data.relaties_owners.map((person, index) => (
                    <PersonRow key={`owner-${index}`} person={person} />
                  ))
                ) : (
                  <Text style={styles.emptyMeta}>--</Text>
                )}
              </SectionCard>

              <SectionTitle
                title={t("Contact")}
                onAdd={canUpdateProject ? () => void openRelationOptions("contact") : undefined}
              />
              <SectionCard>
                {data?.connected_relaties?.length ? (
                  data.connected_relaties.map((person, index) => (
                    <PersonRow key={`contact-${index}`} person={person} />
                  ))
                ) : (
                  <Text style={styles.emptyMeta}>--</Text>
                )}
              </SectionCard>

              <SectionTitle
                title={t("Member")}
                onAdd={canUpdateProject ? () => void openRelationOptions("member") : undefined}
              />
              <SectionCard>
                {data?.relaties_members?.length ? (
                  data.relaties_members.map((person, index) => (
                    <PersonRow key={`member-${index}`} person={person} />
                  ))
                ) : (
                  <Text style={styles.emptyMeta}>--</Text>
                )}
              </SectionCard>
            </CollapsibleSection>

            {/* 2. Project Documents */}
            {canReadDocuments ? (
              <CollapsibleSection
                title={t("Project Documents")}
                icon="document-text-outline"
                expanded={openSection === "documents"}
                onToggle={() => toggleSection("documents")}
              >
                <ProjectFilesSections projectId={params.id || data?.id} mode="documents" />
              </CollapsibleSection>
            ) : null}

            {/* 3. Project Photo's */}
            {canReadPhotos ? (
              <CollapsibleSection
                title={t("Project Photo's")}
                icon="images-outline"
                expanded={openSection === "photos"}
                onToggle={() => toggleSection("photos")}
              >
                <ProjectFilesSections projectId={params.id || data?.id} mode="photos" />
                {canSendMail
                  ? renderSendMailButton("pdf", t("Send email (1 x PDF)"))
                  : null}
                {canSendMail
                  ? renderSendMailButton("jpg", t("Send email (separate JPG attachments)"))
                  : null}
              </CollapsibleSection>
            ) : null}

            {/* 4. Project Forms */}
            <CollapsibleSection
              title={t("Project Forms")}
              icon="clipboard-outline"
              expanded={openSection === "forms"}
              onToggle={() => toggleSection("forms")}
            >
              <ProjectFormsSections projectId={params.id || data?.id} />
            </CollapsibleSection>

            {/* 5. Tasks (when present) */}
            {canReadTasks && data?.task_data?.length ? (
              <CollapsibleSection
                title={t("Tasks")}
                icon="checkbox-outline"
                expanded={openSection === "tasks"}
                onToggle={() => toggleSection("tasks")}
              >
                <SectionCard>
                  {data.task_data.map((task, index) => (
                    <TaskCard key={`task-${index}`} task={task} />
                  ))}
                </SectionCard>
              </CollapsibleSection>
            ) : null}

            {/* 6. Tickets (when present) */}
            {canReadTickets && data?.ticket_data?.length ? (
              <CollapsibleSection
                title={t("Ticket")}
                icon="pricetag-outline"
                expanded={openSection === "tickets"}
                onToggle={() => toggleSection("tickets")}
              >
                <SectionCard>
                  {data.ticket_data.map((ticket, index) => (
                    <TicketCard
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
                  ))}
                </SectionCard>
              </CollapsibleSection>
            ) : null}

            {/* 7. Activity (when present) */}
            {data?.project_activity?.length ? (
              <CollapsibleSection
                title={t("Project Activity")}
                icon="time-outline"
                expanded={openSection === "activity"}
                onToggle={() => toggleSection("activity")}
              >
                <SectionCard>
                  {data.project_activity.map((activity, index) => (
                    <ActivityCard key={`activity-${index}`} activity={activity} />
                  ))}
                </SectionCard>
              </CollapsibleSection>
            ) : null}
          </View>

          <View style={styles.bottomSpacer} />
        </KeyboardAwareScrollView>
      )}

      <SelectionBottomSheet
        visible={Boolean(optionType)}
        title={
          optionType === "contact"
            ? t("Select contact")
            : optionType === "member"
              ? t("Select member")
              : t("Select owner")
        }
        searchPlaceholder={t("Search")}
        confirmText={t("Done")}
        options={optionSheetOptions}
        selectedIds={[]}
        onClose={() => setOptionType(null)}
        onConfirm={(selected) => {
          const record = selected[0]?.raw as ProjectRelationRecord | undefined;
          if (record) void addRelation(record);
          else setOptionType(null);
        }}
      />

      <SelectionBottomSheet
        visible={mailContactSheetVisible}
        title={t("Select contact")}
        searchPlaceholder={t("Search")}
        confirmText={t("Done")}
        options={mailContactOptions}
        selectedIds={mailContactId != null ? [mailContactId] : []}
        onClose={() => setMailContactSheetVisible(false)}
        onConfirm={(selected) => {
          const contactId = selected[0]?.id;
          setMailContactSheetVisible(false);
          if (contactId != null && contactId !== "") {
            void openMailPhotos(contactId);
          }
        }}
      />

      <ProjectSendMailPhotosSheet
        visible={mailPhotosSheetVisible}
        projectId={params.id}
        files={mailFiles}
        sending={mailBusy}
        onClose={() => {
          setMailPhotosSheetVisible(false);
          setMailContactId(null);
          setMailFiles(null);
        }}
        onSend={(photoIds) => {
          if (mailContactId == null) return;
          void submitSendMail(mailContactId, photoIds);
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
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  hubMenuText: {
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
  badge: listScreenStyles.statusBadge,
  badgeText: listScreenStyles.statusBadgeText,
});
