import React, { useCallback, useContext, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../../Components/ScreenHeader";
import ApiFeedback from "../../Components/ApiFeedback";
import FallBackImage from "../../Components/FallBackImage";
import SelectionBottomSheet, { type SheetOption } from "../../Components/SelectionBottomSheet";
import { RegisterBackContext } from "../../constants/GoBackContext";
import { useAppData } from "../../context/AppDataContext";
import { useApiErrorState } from "../../hooks/useApiErrorState";
import { hasPermission } from "../../utils/permissionFlags";
import {
  addProjectRelation,
  fetchProjectDetails,
  fetchProjectRelationOptions,
  type ProjectDetail,
  type ProjectPerson,
  type ProjectRelationRecord,
  type ProjectRelationType,
} from "../../services/projectService";
import { parseApiError } from "../../utils/apiError";
import { useScreenInsets } from "../../utils/screenInsets";
import { AppColors } from "../../utils/theme";
import { FONTS } from "../../utils/FONTS";
import { CONNECTION_UI } from "../../utils/connectionTheme";
import { LIST_CARD_SHADOW } from "../../utils/listScreenStyles";
import { Images } from "../../utils/Images";
import { firstRouteParam, goBackFromProjectHub } from "./projectHubRoute";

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

function peopleList(value: ProjectPerson[] | undefined) {
  return Array.isArray(value) ? value : [];
}

export default function ProjectContactsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { permissions } = useAppData();
  const { top, scrollPadding } = useScreenInsets();
  const { setToast } = useContext(RegisterBackContext);
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const projectId = firstRouteParam(params.id);
  const skipNextFocusLoad = React.useRef(true);

  const canReadProjects = hasPermission(permissions, "project_mobile", "read");
  const canUpdateProject = hasPermission(permissions, "project_mobile", "update");

  const [data, setData] = useState<ProjectDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [optionType, setOptionType] = useState<ProjectRelationType | null>(null);
  const [optionRecords, setOptionRecords] = useState<ProjectRelationRecord[]>([]);
  const [optionsBusy, setOptionsBusy] = useState(false);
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

  const openRelationOptions = async (type: ProjectRelationType) => {
    if (!projectId || optionsBusy) return;
    try {
      setOptionsBusy(true);
      const records = await fetchProjectRelationOptions(projectId, type);
      setOptionRecords(Array.isArray(records) ? records : []);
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
    if (!projectId || !optionType) return;
    const type = optionType;
    setOptionType(null);
    try {
      await addProjectRelation(projectId, type, record.id);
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

  if (!canReadProjects) {
    return <Redirect href="/(app)/(tabs)/menu" />;
  }

  const owners = peopleList(data?.relaties_owners);
  const contacts = peopleList(data?.connected_relaties);
  const members = peopleList(data?.relaties_members);

  return (
    <View style={[styles.container, { paddingTop: top }]}>
      <ScreenHeader
        title={t("Project Contacts")}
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
          <SectionTitle
            title={t("Owner")}
            onAdd={canUpdateProject ? () => void openRelationOptions("owner") : undefined}
          />
          <SectionCard>
            {owners.length ? (
              owners.map((person, index) => (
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
            {contacts.length ? (
              contacts.map((person, index) => (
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
            {members.length ? (
              members.map((person, index) => (
                <PersonRow key={`member-${index}`} person={person} />
              ))
            ) : (
              <Text style={styles.emptyMeta}>--</Text>
            )}
          </SectionCard>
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
});
