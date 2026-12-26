import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../../Components/ScreenHeader";
import ApiFeedback from "../../Components/ApiFeedback";
import FallBackImage from "../../Components/FallBackImage";
import SelectionBottomSheet, { type SheetOption } from "../../Components/SelectionBottomSheet";
import ProjectSendMailPhotosSheet from "../../Components/ProjectSendMailPhotosSheet";
import { RegisterBackContext } from "../../constants/GoBackContext";
import { useAppData } from "../../context/AppDataContext";
import { hasPermission } from "../../utils/permissionFlags";
import { resolveSelectedMailPhotoIds } from "../../utils/projectPhotoSelection";
import {
  fetchProjectDetails,
  fetchProjectFiles,
  projectPersonId,
  sendProjectMail,
  type ProjectFilesData,
  type ProjectMailAttachmentMode,
  type ProjectPerson,
} from "../../services/projectService";
import { parseApiError } from "../../utils/apiError";
import { useScreenInsets } from "../../utils/screenInsets";
import { AppColors } from "../../utils/theme";
import { FONTS } from "../../utils/FONTS";
import { CONNECTION_UI } from "../../utils/connectionTheme";
import { Images } from "../../utils/Images";
import ProjectFilesSections from "./ProjectFilesSections";
import { goBackFromProjectHub, readHubProjectId } from "./projectHubRoute";

class PhotosScreenGuard extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

function peopleList(value: ProjectPerson[] | undefined) {
  return Array.isArray(value) ? value : [];
}

export default function ProjectPhotosSectionScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { permissions } = useAppData();
  const { top, scrollPadding } = useScreenInsets();
  const { setToast } = useContext(RegisterBackContext);
  const params = useLocalSearchParams<{ id?: string | string[]; projectId?: string | string[] }>();
  const projectId = readHubProjectId(params);

  const canReadProjects = hasPermission(permissions, "project_mobile", "read");
  const canUpdateProject = hasPermission(permissions, "project_mobile", "update");
  const canReadPhotos = hasPermission(permissions, "project_photos_mobile", "read");
  const canSendMail =
    hasPermission(permissions, "project_send_mail_mobile", "create") || canUpdateProject;

  const [contacts, setContacts] = useState<ProjectPerson[]>([]);
  const [mailContactSheetVisible, setMailContactSheetVisible] = useState(false);
  const [mailPhotosSheetVisible, setMailPhotosSheetVisible] = useState(false);
  const [mailContactId, setMailContactId] = useState<string | number | null>(null);
  const [mailFiles, setMailFiles] = useState<ProjectFilesData | null>(null);
  const [mailBusy, setMailBusy] = useState(false);
  const [mailAttachmentMode, setMailAttachmentMode] = useState<ProjectMailAttachmentMode>("pdf");
  const skipNextFocusLoad = React.useRef(true);

  const loadContacts = useCallback(async () => {
    if (!projectId) {
      setContacts([]);
      return;
    }
    try {
      const response = await fetchProjectDetails(projectId);
      const next = Array.isArray(response?.data) ? response.data[0] : null;
      setContacts(peopleList(next?.connected_relaties));
    } catch {
      setContacts([]);
    }
  }, [projectId]);

  useEffect(() => {
    void loadContacts();
  }, [loadContacts]);

  useFocusEffect(
    useCallback(() => {
      if (skipNextFocusLoad.current) {
        skipNextFocusLoad.current = false;
        return;
      }
      void loadContacts();
    }, [loadContacts])
  );

  const mailContactOptions: SheetOption[] = useMemo(() => {
    const options: SheetOption[] = [];
    contacts.forEach((person) => {
      if (!person) return;
      const id = projectPersonId(person);
      if (id == null || id === "") return;
      options.push({
        id,
        label: person.display_name || String(id),
        raw: person,
      });
    });
    return options;
  }, [contacts]);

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
    if (!projectId) return;
    try {
      setMailBusy(true);
      setMailContactId(contactId);
      const files = await fetchProjectFiles(projectId);
      const mailPhotoIds = await resolveSelectedMailPhotoIds(projectId, files);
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
    if (!projectId || mailBusy) return;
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
      const response = await sendProjectMail(projectId, contactId, photoIds, {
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

  if (!canReadProjects || !canReadPhotos) {
    return <Redirect href="/(app)/(tabs)/menu" />;
  }

  return (
    <PhotosScreenGuard
      fallback={
        <View style={[styles.container, { paddingTop: top }]}>
          <ScreenHeader
            title={t("Project Photo's")}
            onBack={() => goBackFromProjectHub(router, projectId)}
          />
          <ApiFeedback error={{ kind: "unknown", message: t("Something went wrong") }} />
        </View>
      }
    >
      <View style={[styles.container, { paddingTop: top }]}>
        <ScreenHeader
          title={t("Project Photo's")}
          onBack={() => goBackFromProjectHub(router, projectId)}
        />
        {!projectId ? (
          <ApiFeedback error={{ kind: "unknown", message: t("Something went wrong") }} />
        ) : (
          <KeyboardAwareScrollView
            style={styles.scroll}
            contentContainerStyle={[styles.content, { paddingBottom: scrollPadding }]}
            enableOnAndroid
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <ProjectFilesSections projectId={projectId} mode="photos" />
            {canSendMail ? renderSendMailButton("pdf", t("Send email (1 x PDF)")) : null}
            {canSendMail
              ? renderSendMailButton("jpg", t("Send email (separate JPG attachments)"))
              : null}
          </KeyboardAwareScrollView>
        )}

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
          projectId={projectId}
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
    </PhotosScreenGuard>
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
});
