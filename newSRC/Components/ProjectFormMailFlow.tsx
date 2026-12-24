import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import SelectionBottomSheet, { type SheetOption } from "./SelectionBottomSheet";
import ProjectSendMailPhotosSheet from "./ProjectSendMailPhotosSheet";
import {
  fetchProjectDetails,
  fetchProjectFiles,
  projectPersonId,
  sendProjectMail,
  type ProjectFilesData,
  type ProjectPerson,
} from "../services/projectService";
import { resolveSelectedMailPhotoIds } from "../utils/projectPhotoSelection";
import { parseApiError } from "../utils/apiError";

type ToastFn = (toast: {
  top: number;
  text: string;
  type: "success" | "error" | "info";
  visible: boolean;
}) => void;

type Props = {
  projectId: string | number;
  /** Formulier submission id — included so mail PDF combines form + photos. */
  formAnswerSheetId: string | number;
  setToast: ToastFn;
  /** When true, start contact picker once on mount / id change. */
  autoStart?: boolean;
  onIdle?: () => void;
  children?: (api: {
    busy: boolean;
    openMail: () => void;
  }) => React.ReactNode;
};

/**
 * Same send-mail flow as Project Details (contact → photos → projects/send-mail),
 * plus form answer-sheet id so backend can attach form PDF with photos.
 */
export default function ProjectFormMailFlow({
  projectId,
  formAnswerSheetId,
  setToast,
  autoStart = false,
  onIdle,
  children,
}: Props) {
  const { t } = useTranslation();
  const [contacts, setContacts] = useState<ProjectPerson[]>([]);
  const [contactSheetVisible, setContactSheetVisible] = useState(false);
  const [photosSheetVisible, setPhotosSheetVisible] = useState(false);
  const [mailContactId, setMailContactId] = useState<string | number | null>(null);
  const [mailFiles, setMailFiles] = useState<ProjectFilesData | null>(null);
  const [busy, setBusy] = useState(false);
  const autoStartedFor = useRef<string | null>(null);

  const contactOptions: SheetOption[] = useMemo(
    () =>
      contacts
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
    [contacts]
  );

  const openMail = async () => {
    if (busy || !projectId) return;
    try {
      setBusy(true);
      const response = await fetchProjectDetails(projectId);
      const detail =
        response?.status && Array.isArray(response.data) ? response.data[0] : null;
      const nextContacts = detail?.connected_relaties ?? [];
      setContacts(nextContacts);
      if (!nextContacts.length) {
        setToast({
          top: 45,
          text: t("No contact available"),
          type: "error",
          visible: true,
        });
        onIdle?.();
        return;
      }
      setMailContactId(null);
      setMailFiles(null);
      setPhotosSheetVisible(false);
      setContactSheetVisible(true);
    } catch (error) {
      setToast({
        top: 45,
        text: parseApiError(error, t("Something went wrong")).message,
        type: "error",
        visible: true,
      });
      onIdle?.();
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!autoStart) return;
    const key = `${projectId}:${formAnswerSheetId}`;
    if (autoStartedFor.current === key) return;
    autoStartedFor.current = key;
    void openMail();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start once per form id
  }, [autoStart, projectId, formAnswerSheetId]);

  const openPhotos = async (contactId: string | number) => {
    if (!projectId) return;
    try {
      setBusy(true);
      setMailContactId(contactId);
      const files = await fetchProjectFiles(projectId);
      const selectedIds = await resolveSelectedMailPhotoIds(projectId, files);
      if (!selectedIds.length) {
        setToast({
          top: 45,
          text: t("No photos"),
          type: "error",
          visible: true,
        });
        setMailContactId(null);
        setMailFiles(null);
        return;
      }
      setMailFiles(files);
      setPhotosSheetVisible(true);
    } catch (error) {
      setMailContactId(null);
      setMailFiles(null);
      setToast({
        top: 45,
        text: parseApiError(error, t("Something went wrong")).message,
        type: "error",
        visible: true,
      });
      onIdle?.();
    } finally {
      setBusy(false);
    }
  };

  const submit = async (
    contactId: string | number,
    photoIds: Array<string | number>
  ) => {
    if (!projectId || busy) return;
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
      setBusy(true);
      const response = await sendProjectMail(projectId, contactId, photoIds, {
        formAnswerSheetId,
      });
      setToast({
        top: 45,
        text: response.message || t("Mail sent"),
        type: "success",
        visible: true,
      });
      setPhotosSheetVisible(false);
      setMailContactId(null);
      setMailFiles(null);
      onIdle?.();
    } catch (error) {
      setToast({
        top: 45,
        text: parseApiError(error, t("Something went wrong")).message,
        type: "error",
        visible: true,
      });
    } finally {
      setBusy(false);
    }
  };

  const closeAll = () => {
    setContactSheetVisible(false);
    setPhotosSheetVisible(false);
    setMailContactId(null);
    setMailFiles(null);
    onIdle?.();
  };

  return (
    <>
      {children ? children({ busy, openMail: () => void openMail() }) : null}

      <SelectionBottomSheet
        visible={contactSheetVisible}
        title={t("Select contact")}
        searchPlaceholder={t("Search")}
        confirmText={t("Done")}
        options={contactOptions}
        selectedIds={mailContactId != null ? [mailContactId] : []}
        onClose={closeAll}
        onConfirm={(selected) => {
          const contactId = selected[0]?.id;
          setContactSheetVisible(false);
          if (contactId != null && contactId !== "") {
            void openPhotos(contactId);
          } else {
            onIdle?.();
          }
        }}
      />

      <ProjectSendMailPhotosSheet
        visible={photosSheetVisible}
        projectId={projectId}
        files={mailFiles}
        sending={busy}
        onClose={closeAll}
        onSend={(photoIds) => {
          if (mailContactId == null) return;
          void submit(mailContactId, photoIds);
        }}
      />
    </>
  );
}
