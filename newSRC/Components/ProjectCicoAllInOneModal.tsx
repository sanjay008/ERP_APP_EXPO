import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import DateTimePicker, {
  type DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { useTranslation } from "react-i18next";
import AppDatePickerSheet from "./AppDatePickerSheet";
import CenteredPopupModal, { PopupTextInput } from "./CenteredPopupModal";
import FormSelectField from "./FormSelectField";
import SelectionBottomSheet, { type SheetOption } from "./SelectionBottomSheet";
import {
  fetchCicoSession,
  formatCicoDate,
  formatCicoTime,
  getDeviceCoordinates,
  hasOverlappingTimelineEntry,
  hmToMinutes,
  performCicoAllInOne,
  type CicoAddressItem,
  type CicoCoords,
  type CicoSession,
  type OverlapCheckEntry,
} from "../services/timelineCicoService";
import { getApiErrorMessage } from "../utils/apiError";
import { ignoreHardwareBack } from "../utils/modalBack";
import { AppColors } from "../utils/theme";
import { FONTS } from "../utils/FONTS";
import { Images } from "../utils/Images";

type Props = {
  visible: boolean;
  existingEntries: OverlapCheckEntry[];
  onClose: () => void;
  onComplete: () => void;
};

type TimeField = "checkIn" | "checkOut" | null;

const DEFAULT_CHECK_IN = "09:00";
const DEFAULT_CHECK_OUT = "17:30";

function parseYmd(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return new Date();
  return new Date(year, month - 1, day);
}

function formatDisplayDate(value: string) {
  return parseYmd(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function parseHm(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  const date = new Date();
  date.setHours(hours || 0, minutes || 0, 0, 0);
  return date;
}

function projectDisplayName(item: CicoAddressItem): string {
  return String(item.title || item.address || item.id || "").trim();
}

export default function ProjectCicoAllInOneModal({
  visible,
  existingEntries,
  onClose,
  onComplete,
}: Props) {
  const { t } = useTranslation();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [session, setSession] = useState<CicoSession | null>(null);
  const [coords, setCoords] = useState<CicoCoords | null>(null);
  const [formError, setFormError] = useState("");
  const [success, setSuccess] = useState<{ title: string; text: string } | null>(null);

  const [selectedProject, setSelectedProject] = useState<CicoAddressItem | null>(null);
  const [date, setDate] = useState(formatCicoDate());
  const [checkInTime, setCheckInTime] = useState(DEFAULT_CHECK_IN);
  const [checkOutTime, setCheckOutTime] = useState(DEFAULT_CHECK_OUT);
  const [breakMinutes, setBreakMinutes] = useState("0");
  const [description, setDescription] = useState("");

  const [projectSheetOpen, setProjectSheetOpen] = useState(false);
  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [activeTimePicker, setActiveTimePicker] = useState<TimeField>(null);

  const projects = useMemo(
    () => session?.addressBuckets?.Project || [],
    [session]
  );

  const projectOptions = useMemo<SheetOption[]>(
    () =>
      projects.map((item, idx) => ({
        id: item.id != null ? item.id : `project-${idx}`,
        label: projectDisplayName(item),
        subtitle:
          item.title && item.address && item.title !== item.address
            ? item.address
            : undefined,
        raw: item,
      })),
    [projects]
  );

  const resetForm = useCallback((projectList: CicoAddressItem[] = []) => {
    setSelectedProject(projectList.length === 1 ? projectList[0] : null);
    setDate(formatCicoDate());
    setCheckInTime(DEFAULT_CHECK_IN);
    setCheckOutTime(DEFAULT_CHECK_OUT);
    setBreakMinutes("0");
    setDescription("");
    setFormError("");
    setProjectSheetOpen(false);
    setDatePickerOpen(false);
    setActiveTimePicker(null);
  }, []);

  const bootstrap = useCallback(async () => {
    setLoading(true);
    setFormError("");
    setSuccess(null);
    try {
      const cico = await fetchCicoSession(formatCicoDate());
      setSession(cico);
      const list = cico.addressBuckets?.Project || [];
      resetForm(list);
      getDeviceCoordinates()
        .then(setCoords)
        .catch(() => setCoords(null));
    } catch (error) {
      setFormError(getApiErrorMessage(error, t("Something went wrong")));
    } finally {
      setLoading(false);
    }
  }, [resetForm, t]);

  useEffect(() => {
    if (!visible) {
      setSuccess(null);
      setSubmitting(false);
      setFormError("");
      setProjectSheetOpen(false);
      setDatePickerOpen(false);
      setActiveTimePicker(null);
      return;
    }
    void bootstrap();
  }, [visible, bootstrap]);

  const validate = (): { ok: true; breakMins: number } | { ok: false; message: string } => {
    if (!selectedProject) {
      return { ok: false, message: t("Select project") };
    }
    if (!date.trim()) {
      return { ok: false, message: t("This field is required") };
    }
    if (!checkInTime.trim() || !checkOutTime.trim()) {
      return { ok: false, message: t("This field is required") };
    }

    const startMins = hmToMinutes(checkInTime);
    const endMins = hmToMinutes(checkOutTime);
    if (!Number.isFinite(startMins) || !Number.isFinite(endMins) || endMins <= startMins) {
      return { ok: false, message: t("Check-out time must be later than check-in time") };
    }

    const trimmedBreak = breakMinutes.trim();
    const parsedBreak = trimmedBreak === "" ? 0 : Number(trimmedBreak);
    if (!Number.isFinite(parsedBreak) || parsedBreak < 0 || !Number.isInteger(parsedBreak)) {
      return { ok: false, message: t("Break time cannot be negative") };
    }

    const totalDuration = endMins - startMins;
    if (parsedBreak >= totalDuration) {
      return { ok: false, message: t("Break time must be less than total duration") };
    }

    if (hasOverlappingTimelineEntry(existingEntries, date, checkInTime, checkOutTime)) {
      return {
        ok: false,
        message: t("This time entry overlaps with an existing entry"),
      };
    }

    return { ok: true, breakMins: parsedBreak };
  };

  const handleSubmit = async () => {
    if (submitting || !session) return;
    const check = validate();
    if (!check.ok) {
      setFormError(check.message);
      return;
    }

    setFormError("");
    setSubmitting(true);
    try {
      await performCicoAllInOne({
        project: selectedProject!,
        date,
        checkInTime,
        checkOutTime,
        breakMinutes: check.breakMins,
        description,
        session,
        coords,
      });

      const summaryProject = projectDisplayName(selectedProject!);
      setSuccess({
        title: t("Time entry saved"),
        text: `${summaryProject}\n${formatDisplayDate(date)} (${checkInTime} - ${checkOutTime})`,
      });
      resetForm(projects);
      onComplete();
    } catch (error) {
      setFormError(getApiErrorMessage(error, t("Something went wrong")));
    } finally {
      setSubmitting(false);
    }
  };

  const onTimeChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === "android") setActiveTimePicker(null);
    if (event.type === "dismissed" || !selected) return;
    const formatted = formatCicoTime(selected);
    if (activeTimePicker === "checkIn") setCheckInTime(formatted);
    else if (activeTimePicker === "checkOut") setCheckOutTime(formatted);
    if (formError) setFormError("");
  };

  if (success) {
    return (
      <Modal
        visible={visible}
        transparent
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={ignoreHardwareBack}
      >
        <View style={styles.successBackdrop}>
          <View style={styles.successCard}>
            <View style={styles.successIconWrap}>
              <Text style={styles.successCheck}>✓</Text>
            </View>
            <Text style={styles.successTitle}>{success.title}</Text>
            <Text style={styles.successText}>{success.text}</Text>
            <Pressable
              style={styles.successOkBtn}
              onPress={() => {
                setSuccess(null);
                onClose();
              }}
            >
              <Text style={styles.successOkText}>{t("Ok")}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    );
  }

  const showForm = !loading && !(formError && !session);

  return (
    <CenteredPopupModal
      visible={visible}
      title={t("Project CICO")}
      onClose={onClose}
      closeDisabled={submitting}
      bodyContentStyle={styles.scrollContent}
      footer={
        showForm ? (
          <Pressable
            style={[styles.submitButton, submitting && styles.submitButtonDisabled]}
            onPress={() => void handleSubmit()}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color={AppColors.white} />
            ) : (
              <Text style={styles.submitButtonText}>{t("Submit")}</Text>
            )}
          </Pressable>
        ) : undefined
      }
      overlays={
        <>
          <AppDatePickerSheet
            visible={datePickerOpen}
            value={parseYmd(date)}
            title={t("Date")}
            onClose={() => setDatePickerOpen(false)}
            onConfirm={(picked) => {
              setDate(formatCicoDate(picked));
              setDatePickerOpen(false);
              if (formError) setFormError("");
            }}
          />

          <SelectionBottomSheet
            visible={projectSheetOpen}
            title={t("Select project")}
            searchPlaceholder={t("Search")}
            confirmText={t("Done")}
            options={projectOptions}
            selectedIds={selectedProject?.id != null ? [selectedProject.id] : []}
            onClose={() => setProjectSheetOpen(false)}
            onConfirm={(selected) => {
              const raw = selected[0]?.raw as CicoAddressItem | undefined;
              if (raw) {
                setSelectedProject(raw);
                if (formError) setFormError("");
              }
              setProjectSheetOpen(false);
            }}
          />

          {activeTimePicker && Platform.OS === "android" ? (
            <DateTimePicker
              value={parseHm(activeTimePicker === "checkIn" ? checkInTime : checkOutTime)}
              mode="time"
              is24Hour
              display="default"
              onChange={onTimeChange}
            />
          ) : null}

          {activeTimePicker && Platform.OS === "ios" ? (
            <Modal transparent animationType="fade" onRequestClose={() => setActiveTimePicker(null)}>
              <View style={styles.iosPickerBackdrop}>
                <View style={styles.iosPickerCard}>
                  <View style={styles.iosPickerHeader}>
                    <Text style={styles.iosPickerTitle}>
                      {activeTimePicker === "checkIn" ? t("Check-in time") : t("Check-out time")}
                    </Text>
                    <Pressable onPress={() => setActiveTimePicker(null)}>
                      <Text style={styles.iosPickerDone}>{t("Done")}</Text>
                    </Pressable>
                  </View>
                  <DateTimePicker
                    value={parseHm(activeTimePicker === "checkIn" ? checkInTime : checkOutTime)}
                    mode="time"
                    is24Hour
                    display="spinner"
                    onChange={onTimeChange}
                  />
                </View>
              </View>
            </Modal>
          ) : null}
        </>
      }
    >
      {loading ? (
        <View style={styles.centerBody}>
          <ActivityIndicator size="large" color={AppColors.primary} />
        </View>
      ) : formError && !session ? (
        <View style={styles.centerBody}>
          <Text style={styles.fieldError}>{formError}</Text>
          <Pressable style={styles.retryBtn} onPress={() => void bootstrap()}>
            <Text style={styles.submitButtonText}>{t("Try again")}</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.formStack}>
          {formError ? <Text style={styles.fieldError}>{formError}</Text> : null}

          {/* 1. Project (always visible; auto-selected if only 1 project exists) */}
          <FormSelectField
            label={t("Project")}
            required
            placeholder={t("Select project")}
            value={selectedProject ? projectDisplayName(selectedProject) : ""}
            disabled={projects.length <= 1 || submitting}
            onPress={() => {
              setFormError("");
              setProjectSheetOpen(true);
            }}
          />

          {/* 2. Date */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>
              {t("Date")}
              <Text style={styles.requiredMark}> *</Text>
            </Text>
            <Pressable
              style={styles.pickerInput}
              onPress={() => setDatePickerOpen(true)}
              disabled={submitting}
            >
              <Text style={styles.pickerInputText}>{formatDisplayDate(date)}</Text>
              <View style={styles.pickerIcon}>
                <Image source={Images.date} style={styles.pickerIconImage} />
              </View>
            </Pressable>
          </View>

          {/* 3 & 4. Check-in time & Check-out time (side-by-side) */}
          <View style={styles.rowFields}>
            <View style={[styles.fieldGroup, styles.halfField]}>
              <Text style={styles.fieldLabel}>
                {t("Check-in time")}
                <Text style={styles.requiredMark}> *</Text>
              </Text>
              <Pressable
                style={styles.pickerInput}
                onPress={() => setActiveTimePicker("checkIn")}
                disabled={submitting}
              >
                <Text style={styles.pickerInputText}>{checkInTime}</Text>
                <View style={styles.pickerIcon}>
                  <Image source={Images.date} style={styles.pickerIconImage} />
                </View>
              </Pressable>
            </View>

            <View style={[styles.fieldGroup, styles.halfField]}>
              <Text style={styles.fieldLabel}>
                {t("Check-out time")}
                <Text style={styles.requiredMark}> *</Text>
              </Text>
              <Pressable
                style={styles.pickerInput}
                onPress={() => setActiveTimePicker("checkOut")}
                disabled={submitting}
              >
                <Text style={styles.pickerInputText}>{checkOutTime}</Text>
                <View style={styles.pickerIcon}>
                  <Image source={Images.date} style={styles.pickerIconImage} />
                </View>
              </Pressable>
            </View>
          </View>

          {/* 5. Break time (in minutes, default: 0) */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t("Break time (minutes)")}</Text>
            <View style={styles.breakInputWrap}>
              <PopupTextInput
                style={styles.breakInput}
                value={breakMinutes}
                onChangeText={(text) => {
                  const digitsOnly = text.replace(/[^0-9]/g, "");
                  setBreakMinutes(digitsOnly);
                  if (formError) setFormError("");
                }}
                keyboardType="number-pad"
                placeholder="0"
                placeholderTextColor={AppColors.placeholder}
                editable={!submitting}
              />
              <Text style={styles.breakUnit}>min</Text>
            </View>
          </View>

          {/* 6. Description */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{t("Description")}</Text>
            <PopupTextInput
              style={styles.descriptionInput}
              value={description}
              onChangeText={(text) => {
                setDescription(text);
                if (formError) setFormError("");
              }}
              placeholder={t("Enter description...")}
              placeholderTextColor={AppColors.placeholder}
              multiline
              editable={!submitting}
            />
          </View>
        </View>
      )}
    </CenteredPopupModal>
  );
}

const styles = StyleSheet.create({
  formStack: {
    gap: 14,
  },
  sheetRoot: {
    flex: 1,
    backgroundColor: AppColors.white,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF1F5",
  },
  headerSpacer: {
    width: 36,
    height: 36,
  },
  headerTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 18,
    color: AppColors.black,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#E5E7EB",
    alignItems: "center",
    justifyContent: "center",
  },
  closeIcon: {
    width: 14,
    height: 14,
    tintColor: AppColors.black,
  },
  centerBody: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 14,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 14,
    paddingBottom: 24,
  },
  fieldGroup: {
    gap: 6,
  },
  rowFields: {
    flexDirection: "row",
    gap: 12,
  },
  halfField: {
    flex: 1,
  },
  fieldLabel: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 13,
    color: AppColors.black,
  },
  requiredMark: {
    color: AppColors.dicline,
  },
  fieldError: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    color: AppColors.dicline,
    backgroundColor: AppColors.diclinelite,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
  },
  pickerInput: {
    height: 48,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D1D5DB",
    paddingLeft: 12,
    paddingRight: 7,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: AppColors.white,
  },
  pickerInputText: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 14,
    color: AppColors.black,
  },
  pickerIcon: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: AppColors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  pickerIconImage: {
    width: 15,
    height: 15,
    tintColor: AppColors.white,
  },
  breakInputWrap: {
    height: 48,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D1D5DB",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: AppColors.white,
  },
  breakInput: {
    flex: 1,
    fontFamily: FONTS.LexendRegular,
    fontSize: 14,
    color: AppColors.black,
    paddingVertical: 0,
  },
  breakUnit: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 13,
    color: AppColors.subtitle,
  },
  descriptionInput: {
    minHeight: 100,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D1D5DB",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: FONTS.LexendRegular,
    fontSize: 14,
    color: AppColors.black,
    textAlignVertical: "top",
    backgroundColor: AppColors.white,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#EEF1F5",
    backgroundColor: AppColors.white,
  },
  submitButton: {
    height: 48,
    borderRadius: 8,
    backgroundColor: AppColors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  retryBtn: {
    minWidth: 140,
    height: 44,
    borderRadius: 8,
    backgroundColor: AppColors.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  submitButtonDisabled: {
    opacity: 0.65,
  },
  submitButtonText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.white,
  },
  successBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  successCard: {
    backgroundColor: AppColors.white,
    borderRadius: 14,
    padding: 24,
    alignItems: "center",
    gap: 10,
  },
  successIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: AppColors.litegreen,
    alignItems: "center",
    justifyContent: "center",
  },
  successCheck: {
    fontSize: 28,
    color: AppColors.green,
    fontWeight: "700",
  },
  successTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 18,
    color: AppColors.black,
  },
  successText: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 14,
    color: AppColors.subtitle,
    textAlign: "center",
  },
  successOkBtn: {
    marginTop: 6,
    minWidth: 120,
    height: 44,
    borderRadius: 8,
    backgroundColor: AppColors.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  successOkText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.white,
  },
  iosPickerBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  iosPickerCard: {
    backgroundColor: AppColors.white,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 24,
  },
  iosPickerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
  },
  iosPickerTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.black,
  },
  iosPickerDone: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.primary,
  },
});
