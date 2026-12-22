import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useNavigation, useRouter } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  BackHandler,
  Image,
  ImageSourcePropType,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import FallBackImage from "../../Components/FallBackImage";
import { useAppData } from "../../context/AppDataContext";
import {
  logoutAndPreservePreferences,
  refreshStoredUserData,
} from "../../utils/authSession";
import { getAppVersionLine, getOtaVersionLine } from "../../utils/appVersionMeta";
import { FONTS } from "../../utils/FONTS";
import { Images } from "../../utils/Images";
import { LIST_UI } from "../../utils/connectionTheme";
import {
  getMissingMedewerkerFields,
  isMedewerkerRole,
  MANDATORY_EMPLOYEE_FIELDS,
  MANDATORY_FIELD_LABEL_KEYS,
  needsMedewerkerProfileCompletion,
  type MandatoryEmployeeField,
} from "../../utils/employeeProfileGuard";
import { isOpenableAddress, openMapsAddress } from "../../utils/openMaps";
import { useScreenInsets } from "../../utils/screenInsets";
import { getData } from "../../utils/storeData";
import { AppColors } from "../../utils/theme";
import { formatPhoneDisplay } from "../../utils/validation";
import {
  getDocumentUploadProgress,
} from "../Documents/types";
import {
  fetchQuickUploadTypes,
  fetchRelatieDocuments,
  isApiSuccess,
  loadDocumentAuthUser,
  parseDocumentTypeCards,
  parseRelatieDocuments,
} from "../Documents/uploadDocumentsApi";

type DetailRow = {
  key: string;
  label: string;
  value: string;
  icon?: ImageSourcePropType;
  ionicon?: keyof typeof Ionicons.glyphMap;
  iconBg: string;
  iconColor: string;
  section?: string;
  isMap?: boolean;
};

type StoredUserData = {
  data?: {
    user?: {
      role?: string;
      profile_image?: string;
      email?: string;
    };
    relaties?: {
      display_name?: string;
      voornaam?: string;
      voorvoegsel?: string;
      achternaam?: string;
      email_adres?: string;
      email_adres_private?: string;
      country_code?: string;
      mobiel?: string;
      contact_telefoon_country_code?: string | number | null;
      telefoon?: string | null;
      google_maps?: string;
      birth_date?: string;
      birth_place?: string;
      country_data?: { id?: number | string; name?: string };
      iban?: string;
      marital_status?: string;
      bsn_nr?: string;
      document_nr?: string;
      facebook_url?: string;
      voertuig_kentekencheck?: string;
      website?: string;
      file_path?: string;
    };
  };
};

type ProfileDetailRow = DetailRow;

function DetailIcon({
  source,
  ionicon,
  backgroundColor,
  tintColor,
}: {
  source?: ImageSourcePropType;
  ionicon?: keyof typeof Ionicons.glyphMap;
  backgroundColor: string;
  tintColor: string;
}) {
  return (
    <View style={[styles.iconBox, { backgroundColor }]}>
      {ionicon ? (
        <Ionicons name={ionicon} size={20} color={tintColor} />
      ) : source ? (
        <Image source={source} style={styles.iconImage} tintColor={tintColor} resizeMode="contain" />
      ) : null}
    </View>
  );
}

function buildDetailRows(
  data: StoredUserData | null,
  t: (key: string) => string
): ProfileDetailRow[] {
  const relaties = data?.data?.relaties;

  const whatsapp =
    relaties?.country_code && relaties?.mobiel
      ? formatPhoneDisplay(String(relaties.country_code), String(relaties.mobiel))
      : "";

  const phone =
    relaties?.contact_telefoon_country_code != null &&
    relaties?.telefoon != null &&
    String(relaties.telefoon).trim() !== ""
      ? formatPhoneDisplay(
          String(relaties.contact_telefoon_country_code),
          String(relaties.telefoon)
        )
      : "";
      console.log("data?.data", data?.data);

  const resolvedName =
    relaties?.display_name?.trim() ||
    [relaties?.voornaam, relaties?.voorvoegsel, relaties?.achternaam]
      .filter((part) => Boolean(part && String(part).trim()))
      .join(" ")
      .trim();

  return [
    {
      key: "name",
      label: t("Naam"),
      value: resolvedName || "-",
      icon: Images.userVector,
      iconBg: "#E8F0FD",
      iconColor: AppColors.primary,
      section: t("Personalia"),
    },
    {
      key: "email",
      label: t("E-mailadres"),
      value: relaties?.email_adres || "-",
      icon: Images.ConnectionMail,
      iconBg: "#FFF8E6",
      iconColor: "#F5A623",
    },
    {
      key: "privateEmail",
      label: t("Prive E-mailadres"),
      value: relaties?.email_adres_private || "-",
      icon: Images.ConnectionMail,
      iconBg: "#FFF8E6",
      iconColor: "#F5A623",
    },
    {
      key: "whatsapp",
      label: t("WhatsApp-nummer"),
      value: whatsapp || "-",
      ionicon: "logo-whatsapp",
      iconBg: "#E7F7E8",
      iconColor: "#25D366",
    },
    {
      key: "phone",
      label: t("Telefoon"),
      value: phone || "-",
      icon: Images.ConnectionPhone,
      iconBg: "#E7F7E8",
      iconColor: "#06AC14",
    },
    {
      key: "address",
      label: t("Adres"),
      value: relaties?.google_maps || "-",
      icon: Images.ConnectionLocation,
      iconBg: "#E6FBFF",
      iconColor: "#00D0FF",
      isMap: isOpenableAddress(relaties?.google_maps),
    },
    {
      key: "birthDate",
      label: t("Geboortedatum"),
      value: relaties?.birth_date || "-",
      icon: Images.CalendarVector,
      iconBg: "#FFF0E6",
      iconColor: "#FF8A00",
    },
    {
      key: "birthPlace",
      label: t("Geboorteplaats"),
      value: relaties?.birth_place || "-",
      icon: Images.ConnectionLocation,
      iconBg: "#E6FBFF",
      iconColor: "#00D0FF",
    },
    {
      key: "nationality",
      label: t("Nationaliteit"),
      value: relaties?.country_data?.name || "-",
      icon: Images.userVector,
      iconBg: "#E8F0FD",
      iconColor: AppColors.primary,
    },
    {
      key: "iban",
      label: t("IBAN"),
      value: relaties?.iban || "-",
      icon: Images.BagVector,
      iconBg: "#E7F7E8",
      iconColor: "#06AC14",
      section: t("Financieel"),
    },
    {
      key: "marital",
      label: t("Burgerlijke staat"),
      value: relaties?.marital_status || "-",
      icon: Images.ConnectionStatus,
      iconBg: "#FFE6EF",
      iconColor: "#FF005E",
    },
    {
      key: "bsn",
      label: t("Burgerservicenummer (BSN) "),
      value: relaties?.bsn_nr || "-",
      icon: Images.NoteIcon,
      iconBg: "#F2E6FF",
      iconColor: "#7C00FF",
    },
    {
      key: "document",
      label: t("Document nr (ID/Paspoort)"),
      value: relaties?.document_nr || "-",
      icon: Images.NoteIcon,
      iconBg: "#F2E6FF",
      iconColor: "#7C00FF",
    },
    {
      key: "facebook",
      label: t("Facebook"),
      value: relaties?.facebook_url || "-",
      icon: Images.ConnectionFacebook,
      iconBg: "#E6EBFF",
      iconColor: "#0037FF",
    },
    {
      key: "linkedin",
      label: t("LinkedIn"),
      value: relaties?.voertuig_kentekencheck || "-",
      icon: Images.ConnectionLinkedin,
      iconBg: "#FFE6EF",
      iconColor: "#FF005E",
    },
  ];
}

export default function ProfileScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const { clearAppData } = useAppData();
  const { top, scrollPadding } = useScreenInsets();

  const [userData, setUserData] = useState<StoredUserData | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [backTooltipVisible, setBackTooltipVisible] = useState(false);
  const tooltipTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [docProgress, setDocProgress] = useState({
    done: 0,
    total: 0,
    remaining: 0,
    percent: 0,
  });

  const isMedewerker = useMemo(
    () => isMedewerkerRole(userData?.data?.user?.role),
    [userData]
  );

  const missingFields = useMemo<MandatoryEmployeeField[]>(
    () => getMissingMedewerkerFields(userData),
    [userData]
  );

  const missingFieldSet = useMemo(() => new Set<string>(missingFields), [missingFields]);
  const mandatoryFieldSet = useMemo(() => new Set<string>(MANDATORY_EMPLOYEE_FIELDS), []);
  const isMandatoryLocked = useMemo(
    () => needsMedewerkerProfileCompletion(userData),
    [userData]
  );

  const missingLabelsText = useMemo(
    () => missingFields.map((key) => t(MANDATORY_FIELD_LABEL_KEYS[key])).join(", "),
    [missingFields, t]
  );

  const showLockedTooltip = useCallback(() => {
    setBackTooltipVisible(true);
    if (tooltipTimerRef.current) clearTimeout(tooltipTimerRef.current);
    tooltipTimerRef.current = setTimeout(() => {
      setBackTooltipVisible(false);
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (tooltipTimerRef.current) clearTimeout(tooltipTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isMandatoryLocked) {
      setBackTooltipVisible(false);
    }
    navigation.setOptions({ gestureEnabled: !isMandatoryLocked });
  }, [isMandatoryLocked, navigation]);

  useFocusEffect(
    useCallback(() => {
      if (!isMandatoryLocked) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        showLockedTooltip();
        return true;
      });
      return () => sub.remove();
    }, [isMandatoryLocked, showLockedTooltip])
  );

  const handleBackPress = useCallback(() => {
    if (isMandatoryLocked) {
      showLockedTooltip();
      return;
    }
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(app)/(tabs)/menu");
    }
  }, [isMandatoryLocked, router, showLockedTooltip]);

  const openEditProfile = useCallback(() => {
    setBackTooltipVisible(false);
    router.push("/(app)/profile/edit");
  }, [router]);

  const handleLogout = useCallback(() => {
    Alert.alert(
      t("Logout"),
      t("Are you sure you want to logout?"),
      [
        { text: t("Cancel"), style: "cancel" },
        {
          text: t("Logout"),
          style: "destructive",
          onPress: async () => {
            await logoutAndPreservePreferences();
            clearAppData();
            router.replace("/registration/company");
          },
        },
      ]
    );
  }, [clearAppData, router, t]);

  const loadDocumentProgress = useCallback(async () => {
    try {
      const authUser = await loadDocumentAuthUser();
      const [mobileResult, allResult, docsResult] = await Promise.allSettled([
        fetchQuickUploadTypes(authUser, true),
        fetchQuickUploadTypes(authUser, false),
        fetchRelatieDocuments(authUser),
      ]);
      const mobileRes = mobileResult.status === "fulfilled" ? mobileResult.value : null;
      const allRes = allResult.status === "fulfilled" ? allResult.value : null;
      const docsRes = docsResult.status === "fulfilled" ? docsResult.value : null;
      const types =
        isApiSuccess(mobileRes) || isApiSuccess(allRes)
          ? parseDocumentTypeCards(mobileRes, allRes)
          : parseDocumentTypeCards(null, null);
      const documents = isApiSuccess(docsRes) ? parseRelatieDocuments(docsRes) : [];
      setDocProgress(getDocumentUploadProgress(types, documents));
    } catch {
      setDocProgress({ done: 0, total: 0, remaining: 0, percent: 0 });
    }
  }, []);

  const loadProfile = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) {
      await refreshStoredUserData({ force: true });
    }
    const stored = await getData("USERDATA");
    if (stored) setUserData(stored);
    await loadDocumentProgress();
  }, [loadDocumentProgress]);

  useFocusEffect(
    useCallback(() => {
      loadProfile();
    }, [loadProfile])
  );

  const rows = useMemo(() => buildDetailRows(userData, t), [userData, t]);

  const displayName = userData?.data?.relaties?.display_name || "-";
  const displayEmail =
    userData?.data?.relaties?.email_adres ||
    userData?.data?.user?.email ||
    "-";
  const displayRole = userData?.data?.user?.role || "";
  const profileImage =
    userData?.data?.user?.profile_image || userData?.data?.relaties?.file_path || null;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadProfile(true);
    setRefreshing(false);
  }, [loadProfile]);

  return (
    <View style={[styles.container, { paddingTop: top }]}>
      <StatusBar barStyle="dark-content" backgroundColor={AppColors.white} />

      <View style={styles.header}>
        <Pressable
          style={[styles.headerBtn, isMandatoryLocked && styles.headerBtnLocked]}
          onPress={handleBackPress}
        >
          <FallBackImage
            source={Images.BackIcon}
            style={[styles.backIcon, isMandatoryLocked && styles.backIconLocked]}
            resizeMode="contain"
          />
        </Pressable>

        <Text style={styles.headerTitle} numberOfLines={1}>
          {t("My Profile")}
        </Text>

        <View style={styles.headerActions}>
          <Pressable
            style={styles.headerBtn}
            onPress={() => {
              if (isMandatoryLocked) {
                showLockedTooltip();
                return;
              }
              router.push("/(app)/profile/settings");
            }}
          >
            <Ionicons name="settings-outline" size={18} color={AppColors.black} />
          </Pressable>
          <Pressable
            style={[styles.headerBtn, isMandatoryLocked && styles.headerEditHighlight]}
            onPress={openEditProfile}
          >
            <Image
              source={Images.EditVector}
              style={[styles.editIcon, isMandatoryLocked && styles.editIconHighlight]}
              resizeMode="contain"
            />
          </Pressable>
        </View>
      </View>

      {backTooltipVisible && isMandatoryLocked ? (
        <View style={[styles.tooltipWrap, { top: top + 56 }]}>
          <View style={styles.tooltipCaret} />
          <View style={styles.tooltipCard}>
            <View style={styles.tooltipHeader}>
              <Ionicons name="alert-circle" size={18} color="#F59E0B" />
              <Text style={styles.tooltipTitle}>{t("Mandatory fields required")}</Text>
              <Pressable onPress={() => setBackTooltipVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={16} color="#D1D5DB" />
              </Pressable>
            </View>
            <Text style={styles.tooltipText}>
              {t("Please fill and save these mandatory fields before going back:")}{" "}
              <Text style={styles.tooltipFields}>{missingLabelsText}</Text>
            </Text>
            <Pressable style={styles.tooltipAction} onPress={openEditProfile}>
              <Text style={styles.tooltipActionText}>{t("Complete now")}</Text>
              <Ionicons name="arrow-forward" size={14} color={AppColors.white} />
            </Pressable>
          </View>
        </View>
      ) : null}

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: scrollPadding }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[AppColors.primary]}
            tintColor={AppColors.primary}
          />
        }
      >
        <View style={styles.profileRow}>
          <FallBackImage
            source={profileImage ? { uri: profileImage } : Images.DefaultImage}
            style={styles.avatar}
            resizeMode="cover"
          />
          <View style={styles.profileText}>
            <Text style={styles.profileName} numberOfLines={1}>
              {displayName}
            </Text>
            {displayRole ? (
              <Text style={styles.profileRole} numberOfLines={1}>
                {displayRole}
              </Text>
            ) : null}
            <Text style={styles.profileEmail} numberOfLines={1}>
              {displayEmail}
            </Text>
          </View>
        </View>

        {isMandatoryLocked ? (
          <View style={styles.mandatoryBanner}>
            <View style={styles.mandatoryBannerTop}>
              <View style={styles.mandatoryBannerIcon}>
                <Ionicons name="warning-outline" size={20} color="#B45309" />
              </View>
              <View style={styles.mandatoryBannerCopy}>
                <Text style={styles.mandatoryBannerTitle}>
                  {t("Complete your profile")}
                </Text>
                <Text style={styles.mandatoryBannerDesc}>
                  {t("Please fill and save your mandatory details to continue:")}{" "}
                  <Text style={styles.mandatoryBannerMissing}>{missingLabelsText}</Text>
                </Text>
              </View>
            </View>
            <Pressable style={styles.mandatoryBannerBtn} onPress={openEditProfile}>
              <Ionicons name="create-outline" size={16} color={AppColors.white} />
              <Text style={styles.mandatoryBannerBtnText}>{t("Complete now")}</Text>
            </Pressable>
          </View>
        ) : null}

        <Pressable
          style={styles.uploadDocsRow}
          onPress={() => router.push("/(app)/documents")}
        >
          <View style={styles.uploadDocsIconBox}>
            <Image source={Images.documentlogo} style={styles.uploadDocsIcon} resizeMode="contain" />
          </View>
          <View style={styles.uploadDocsText}>
            <Text style={styles.uploadDocsTitle}>{t("Upload Documents")}</Text>
            <Text style={styles.uploadDocsSubtitle} numberOfLines={1}>
              {docProgress.total
                ? docProgress.remaining
                  ? `${docProgress.done}/${docProgress.total} ${t("uploaded")} · ${docProgress.remaining} ${t("remaining")}`
                  : `${docProgress.done}/${docProgress.total} ${t("uploaded")}`
                : t("Paspoort, ID, Driving Licence")}
            </Text>
            {docProgress.total ? (
              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${docProgress.percent}%`,
                      backgroundColor:
                        docProgress.percent >= 100 ? "#06AC14" : AppColors.primary,
                    },
                  ]}
                />
              </View>
            ) : null}
          </View>
          {docProgress.total ? (
            <Text style={styles.progressPercent}>{`${docProgress.percent}%`}</Text>
          ) : (
            <Ionicons name="chevron-forward" size={18} color={AppColors.subtitle} />
          )}
        </Pressable>

        <Text style={styles.sectionTitle}>{t("Personal Details")}</Text>

        <View style={styles.detailsList}>
          {rows.map((row, index) => {
            const isMandatory = isMedewerker && mandatoryFieldSet.has(row.key);
            const isMissing = isMandatory && missingFieldSet.has(row.key);
            const rowContent = (
              <View
                style={[
                  styles.row,
                  index === rows.length - 1 && styles.rowLast,
                  isMissing && styles.rowMissing,
                ]}
              >
                <DetailIcon
                  source={row.icon}
                  ionicon={row.ionicon}
                  backgroundColor={row.iconBg}
                  tintColor={row.iconColor}
                />
                <View style={styles.rowBody}>
                  <View style={styles.rowLabelWrap}>
                    <Text style={styles.rowLabel}>{row.label}</Text>
                    {isMandatory ? (
                      <View
                        style={[
                          styles.mandatoryPill,
                          isMissing ? styles.mandatoryPillMissing : styles.mandatoryPillDone,
                        ]}
                      >
                        <Text
                          style={[
                            styles.mandatoryPillText,
                            isMissing
                              ? styles.mandatoryPillTextMissing
                              : styles.mandatoryPillTextDone,
                          ]}
                        >
                          {isMissing ? t("Required") : t("Completed")}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  {isMissing ? (
                    <Text style={styles.rowMissingValue}>{t("Tap to fill")}</Text>
                  ) : row.isMap ? (
                    <Pressable onPress={() => openMapsAddress(row.value)}>
                      <Text style={styles.rowLink}>{row.value}</Text>
                    </Pressable>
                  ) : (
                    <Text style={styles.rowValue}>{row.value}</Text>
                  )}
                </View>
                {isMissing ? (
                  <Ionicons name="chevron-forward" size={18} color="#B45309" />
                ) : null}
              </View>
            );

            return (
              <View key={row.key}>
                {row.section ? (
                  <Text style={[styles.groupTitle, index > 0 && styles.groupTitleSpaced]}>
                    {row.section}
                  </Text>
                ) : null}
                {isMissing ? (
                  <Pressable onPress={openEditProfile}>{rowContent}</Pressable>
                ) : (
                  rowContent
                )}
              </View>
            );
          })}
        </View>

        <Pressable style={styles.logoutBtn} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color="#DC2626" />
          <Text style={styles.logoutBtnText}>{t("Logout")}</Text>
        </Pressable>

        <View style={styles.versionFooter}>
          <Text style={styles.versionText}>{getAppVersionLine(t)}</Text>
          <Text style={[styles.versionText, styles.otaVersionText]}>
            {getOtaVersionLine()}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: AppColors.white,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: LIST_UI.screenPadding,
    paddingVertical: LIST_UI.headerPaddingV,
    borderBottomWidth: 1,
    borderBottomColor: "#EEEEEE",
  },
  headerBtn: {
    width: LIST_UI.buttonSize,
    height: LIST_UI.buttonSize,
    borderRadius: LIST_UI.radiusButton,
    backgroundColor: LIST_UI.surface,
    borderWidth: 1,
    borderColor: LIST_UI.border,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1,
  },
  backIcon: {
    width: 18,
    height: 18,
  },
  editIcon: {
    width: 18,
    height: 18,
    tintColor: AppColors.black,
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 17,
    color: AppColors.black,
    marginHorizontal: 8,
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  content: {
    paddingHorizontal: LIST_UI.screenPadding,
    paddingTop: 20,
  },
  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 16,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: "#F3F4F6",
  },
  profileText: {
    flex: 1,
    justifyContent: "center",
  },
  profileName: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 18,
    lineHeight: 24,
    color: AppColors.black,
    marginBottom: 2,
  },
  profileRole: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 13,
    lineHeight: 18,
    color: AppColors.primary,
    marginBottom: 2,
    textTransform: "capitalize",
  },
  profileEmail: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    lineHeight: 18,
    color: AppColors.subtitle,
  },
  uploadDocsRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: AppColors.white,
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: "#DFE5EA",
    marginBottom: 24,
    gap: 12,
  },
  uploadDocsIconBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: "#EEF3FD",
    alignItems: "center",
    justifyContent: "center",
  },
  uploadDocsIcon: {
    width: 22,
    height: 22,
  },
  uploadDocsText: {
    flex: 1,
    gap: 3,
  },
  uploadDocsTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.black,
  },
  uploadDocsSubtitle: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 12,
    color: AppColors.subtitle,
  },
  progressTrack: {
    height: 6,
    borderRadius: 4,
    backgroundColor: "#E8EEF5",
    overflow: "hidden",
    marginTop: 6,
  },
  progressFill: {
    height: "100%",
    borderRadius: 4,
  },
  progressPercent: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 13,
    color: AppColors.primary,
  },
  sectionTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 16,
    lineHeight: 22,
    color: AppColors.black,
    marginBottom: 8,
  },
  groupTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    lineHeight: 20,
    color: AppColors.black,
    marginTop: 4,
    marginBottom: 4,
  },
  groupTitleSpaced: {
    marginTop: 20,
  },
  detailsList: {
    backgroundColor: AppColors.white,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#E5E7EB",
    borderStyle: "dashed",
    gap: 12,
  },
  rowLast: {
    borderBottomWidth: 0,
  },
  iconBox: {
    width: LIST_UI.detailIconSize,
    height: LIST_UI.detailIconSize,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  iconImage: {
    width: 20,
    height: 20,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  rowLabel: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 13,
    lineHeight: 18,
    color: AppColors.subtitle,
    marginBottom: 4,
  },
  rowValue: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 15,
    lineHeight: 22,
    color: AppColors.black,
  },
  rowLink: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 15,
    lineHeight: 22,
    color: AppColors.primary,
    textDecorationLine: "underline",
  },
  headerBtnLocked: {
    opacity: 0.65,
  },
  backIconLocked: {
    tintColor: AppColors.subtitle,
  },
  headerEditHighlight: {
    backgroundColor: AppColors.primary,
    borderColor: AppColors.primary,
  },
  editIconHighlight: {
    tintColor: AppColors.white,
  },
  tooltipWrap: {
    position: "absolute",
    left: LIST_UI.screenPadding,
    right: LIST_UI.screenPadding,
    zIndex: 50,
  },
  tooltipCaret: {
    width: 12,
    height: 12,
    backgroundColor: "#1F2937",
    transform: [{ rotate: "45deg" }],
    marginLeft: 14,
    marginBottom: -6,
  },
  tooltipCard: {
    backgroundColor: "#1F2937",
    borderRadius: 12,
    padding: 14,
    gap: 8,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  tooltipHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  tooltipTitle: {
    flex: 1,
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 13,
    color: AppColors.white,
  },
  tooltipText: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 12,
    lineHeight: 18,
    color: "#E5E7EB",
  },
  tooltipFields: {
    fontFamily: FONTS.LexendSemiBold,
    color: "#FCD34D",
  },
  tooltipAction: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: AppColors.primary,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 2,
  },
  tooltipActionText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 12,
    color: AppColors.white,
  },
  mandatoryBanner: {
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#F59E0B",
    borderRadius: 12,
    padding: 14,
    gap: 12,
    marginBottom: 18,
  },
  mandatoryBannerTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  mandatoryBannerIcon: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: "#FEF3C7",
    alignItems: "center",
    justifyContent: "center",
  },
  mandatoryBannerCopy: {
    flex: 1,
    gap: 3,
  },
  mandatoryBannerTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: "#92400E",
  },
  mandatoryBannerDesc: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 12,
    lineHeight: 18,
    color: "#78350F",
  },
  mandatoryBannerMissing: {
    fontFamily: FONTS.LexendSemiBold,
    color: "#B45309",
  },
  mandatoryBannerBtn: {
    backgroundColor: AppColors.primary,
    borderRadius: 8,
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  mandatoryBannerBtnText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 13,
    color: AppColors.white,
  },
  rowMissing: {
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#F59E0B",
    borderStyle: "solid",
    borderRadius: 10,
    paddingHorizontal: 10,
    marginVertical: 4,
    alignItems: "center",
  },
  rowLabelWrap: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 2,
  },
  mandatoryPill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  mandatoryPillMissing: {
    backgroundColor: "#FEE2E2",
  },
  mandatoryPillDone: {
    backgroundColor: "#DCFCE7",
  },
  mandatoryPillText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 10,
  },
  mandatoryPillTextMissing: {
    color: "#B91C1C",
  },
  mandatoryPillTextDone: {
    color: "#15803D",
  },
  rowMissingValue: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 13,
    color: "#B45309",
  },
  logoutBtn: {
    marginTop: 24,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FCA5A5",
    backgroundColor: "#FEF2F2",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  logoutBtnText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: "#DC2626",
  },
  versionFooter: {
    marginTop: 15,
    marginBottom: 8,
    alignItems: "center",
  },
  versionText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 13,
    color: AppColors.black,
    textAlign: "center",
  },
  otaVersionText: {
    marginTop: 4,
  },
});
