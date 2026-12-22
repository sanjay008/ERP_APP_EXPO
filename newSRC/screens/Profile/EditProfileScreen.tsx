import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import AuthButton from "../../Components/Auth/AuthButton";
import AuthInput from "../../Components/Auth/AuthInput";
import CountryPicker from "../../Components/Auth/CountryPicker";
import FormSelectField from "../../Components/FormSelectField";
import SelectionBottomSheet, { type SheetOption } from "../../Components/SelectionBottomSheet";
import { GooglePlacesField } from "../../Components/GooglePlacesInput";
import ScreenHeader from "../../Components/ScreenHeader";
import FallBackImage from "../../Components/FallBackImage";
import { RegisterBackContext } from "../../constants/GoBackContext";
import {
  loadProfileSession,
  updateProfileDetails,
  type ProfileImageAsset,
} from "../../services/profileService";
import { fetchCountries, type CountryItem } from "../../services/authService";
import ApiService from "../../utils/Apiservice";
import apiConstants from "../../utils/apiConstants";
import { getData } from "../../utils/storeData";
import { pickProfileImage } from "../../utils/profileImagePicker";
import { getApiErrorMessage, isValidEmail } from "../../utils/validation";
import { mergeApiCountries } from "../../utils/countryListHelper";
import {
  hasMandatoryValue,
  hasMandatoryWhatsapp,
  isMedewerkerRole,
  needsDocumentCompletion,
  needsMedewerkerPhase2Prompt,
  needsMedewerkerProfileCompletion,
} from "../../utils/employeeProfileGuard";
import { useScreenInsets } from "../../utils/screenInsets";
import { AppColors } from "../../utils/theme";
import { FONTS } from "../../utils/FONTS";
import { Images } from "../../utils/Images";
import { LIST_UI } from "../../utils/connectionTheme";
import { listScreenStyles } from "../../utils/listScreenStyles";
import { authTypography } from "../../utils/authTypography";

const formatDate = (value: Date) => {
  const day = String(value.getDate()).padStart(2, "0");
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const year = value.getFullYear();
  return `${day}-${month}-${year}`;
};

const parseDate = (value: string) => {
  if (!value) return new Date(1990, 0, 1);
  const [day, month, year] = value.split("-").map(Number);
  if (!day || !month || !year) return new Date(1990, 0, 1);
  return new Date(year, month - 1, day);
};

type CountryOption = { id: string | number; name: string };
type MaritalOption = { id: string | number; name: string };

export default function EditProfileScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ onboarding?: string }>();
  const isPhase2Focus = params.onboarding === "phase2";
  const { top, scrollPadding } = useScreenInsets();
  const { setToast } = useContext(RegisterBackContext);

  const scrollRef = useRef<KeyboardAwareScrollView | null>(null);
  const fieldOffsetsRef = useRef<Record<string, number>>({});
  const hasAutoScrolledRef = useRef(false);

  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [userId, setUserId] = useState<number | string>("");
  const [verifyToken, setVerifyToken] = useState("");
  const [userRole, setUserRole] = useState("");
  const [existingImageUri, setExistingImageUri] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [salutation, setSalutation] = useState("");
  const [firstName, setFirstName] = useState("");
  const [middleName, setMiddleName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [privateEmail, setPrivateEmail] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [countryCode, setCountryCode] = useState("31");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneCountryCode, setPhoneCountryCode] = useState("31");
  const [address, setAddress] = useState("");
  const [birthPlace, setBirthPlace] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [nationalityId, setNationalityId] = useState<string | number>("");
  const [nationalityName, setNationalityName] = useState("");
  const [iban, setIban] = useState("");
  const [maritalStatusId, setMaritalStatusId] = useState<string | number>("");
  const [maritalStatusName, setMaritalStatusName] = useState("");
  const [bsn, setBsn] = useState("");
  const [documentNumber, setDocumentNumber] = useState("");
  const [facebookUrl, setFacebookUrl] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [profileImage, setProfileImage] = useState<ProfileImageAsset | null>(null);
  const [datePickerOpen, setDatePickerOpen] = useState(false);

  const [countries, setCountries] = useState<CountryOption[]>([]);
  const [phoneCountries, setPhoneCountries] = useState<CountryItem[]>([]);
  const [maritalOptions, setMaritalOptions] = useState<MaritalOption[]>([]);
  const [activeSheet, setActiveSheet] = useState<"salutation" | "nationality" | "marital" | null>(
    null
  );

  const salutationOptions = useMemo<SheetOption[]>(
    () => [
      { id: "fam", label: t("fam") },
      { id: "dhr", label: t("dhr") },
      { id: "mevr", label: t("mevr") },
    ],
    [t]
  );

  const nationalitySheetOptions = useMemo<SheetOption[]>(
    () => countries.map((item) => ({ id: item.id, label: item.name, raw: item })),
    [countries]
  );

  const maritalSheetOptions = useMemo<SheetOption[]>(
    () => maritalOptions.map((item) => ({ id: item.id, label: item.name, raw: item })),
    [maritalOptions]
  );

  const mergedPhoneCountries = useMemo(
    () => mergeApiCountries(phoneCountries),
    [phoneCountries]
  );

  const loadLookups = useCallback(async () => {
    try {
      const userdata = await getData("USERDATA");
      const token = userdata?.data?.user?.verify_token;
      const relatiesId = userdata?.data?.relaties?.id;
      const role = userdata?.data?.user?.role;
      const uid = userdata?.data?.user?.id;

      const [countryRes, maritalRes, phoneCountryRes] = await Promise.all([
        ApiService<CountryOption[]>(apiConstants.get_country_list, {
          customData: {
            token,
            relaties_id: relatiesId,
            role,
          },
        }),
        ApiService<MaritalOption[]>(apiConstants.maritalstatus, {
          includeToken: true,
          customData: {
            relaties_id: relatiesId,
            role,
            user_id: uid,
          },
        }),
        fetchCountries(),
      ]);

      if (countryRes?.status && Array.isArray(countryRes.data)) {
        setCountries(countryRes.data);
      }
      if (maritalRes?.status && Array.isArray(maritalRes.data)) {
        setMaritalOptions(maritalRes.data);
      }
      if (phoneCountryRes?.status && Array.isArray(phoneCountryRes.data)) {
        setPhoneCountries(phoneCountryRes.data);
      }
    } catch {
      // Keep form usable without lookup lists.
    }
  }, []);

  const loadProfile = useCallback(async () => {
    setInitialLoading(true);
    try {
      const { session } = await loadProfileSession();
      const user = session?.user;
      const relaties = session?.relaties;

      setUserId(user?.id ?? "");
      setVerifyToken(user?.verify_token ?? "");
      setUserRole(String(user?.role ?? ""));
      setExistingImageUri(user?.profile_image || relaties?.file_path || null);
      setSalutation(relaties?.aanhef || "");
      setFirstName(relaties?.voornaam || "");
      setMiddleName(relaties?.voorvoegsel || "");
      setLastName(relaties?.achternaam || "");
      setEmail(relaties?.email_adres || "");
      setPrivateEmail(relaties?.email_adres_private || "");
      setWhatsappNumber(relaties?.mobiel || "");
      setCountryCode(String(relaties?.country_code || "31"));
      setPhoneNumber(relaties?.telefoon || "");
      setPhoneCountryCode(String(relaties?.contact_telefoon_country_code || "31"));
      setAddress(relaties?.google_maps || "");
      setBirthPlace(relaties?.birth_place || "");
      setBirthDate(relaties?.birth_date || "");
      setNationalityId(relaties?.country_data?.id || "");
      setNationalityName(relaties?.country_data?.name || "");
      setIban(relaties?.iban || "");
      setMaritalStatusId(relaties?.marital_status_id || "");
      setMaritalStatusName(relaties?.marital_status || "");
      setBsn(relaties?.bsn_nr || "");
      setDocumentNumber(relaties?.document_nr || "");
      setFacebookUrl(relaties?.facebook_url || "");
      setLinkedinUrl(relaties?.voertuig_kentekencheck || "");
    } finally {
      setInitialLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
    loadLookups();
  }, [loadProfile, loadLookups]);

  useEffect(() => {
    const code = countryCode.replace(/[^\d]/g, "");
    if (code === "31" && whatsappNumber.length === 0) {
      setWhatsappNumber("06");
      return;
    }
    if (code !== "31" && whatsappNumber === "06") {
      setWhatsappNumber("");
    }
  }, [countryCode, whatsappNumber]);

  useEffect(() => {
    const code = phoneCountryCode.replace(/[^\d]/g, "");
    if (code === "31" && phoneNumber.length === 0) {
      setPhoneNumber("06");
      return;
    }
    if (code !== "31" && phoneNumber === "06") {
      setPhoneNumber("");
    }
  }, [phoneCountryCode, phoneNumber]);

  const pickImage = async () => {
    const result = await pickProfileImage("gallery");
    if (result.ok) setProfileImage(result.asset);
  };

  const isMedewerker = isMedewerkerRole(userRole);

  const missingPhase1 = useMemo(() => {
    const list: Array<{ key: string; label: string }> = [];
    if (!hasMandatoryValue(firstName) && !hasMandatoryValue(lastName)) {
      list.push({ key: "firstName", label: t("Naam") });
    }
    if (!hasMandatoryValue(email) || !isValidEmail(email)) {
      list.push({ key: "email", label: t("E-mailadres") });
    }
    if (!hasMandatoryWhatsapp(whatsappNumber)) {
      list.push({ key: "whatsapp", label: t("WhatsApp-nummer") });
    }
    if (!hasMandatoryValue(address)) {
      list.push({ key: "address", label: t("Adres") });
    }
    return list;
  }, [firstName, lastName, email, whatsappNumber, address, t]);

  const missingPhase2 = useMemo(() => {
    const list: Array<{ key: string; label: string }> = [];
    if (!hasMandatoryValue(birthPlace)) {
      list.push({ key: "birthPlace", label: t("Geboorteplaats") });
    }
    if (!hasMandatoryValue(birthDate)) {
      list.push({ key: "birthDate", label: t("Geboortedatum") });
    }
    if (!hasMandatoryValue(nationalityName)) {
      list.push({ key: "nationality", label: t("Nationaliteit") });
    }
    if (!hasMandatoryValue(iban)) {
      list.push({ key: "iban", label: t("IBAN") });
    }
    if (!hasMandatoryValue(maritalStatusName)) {
      list.push({ key: "marital", label: t("Burgerlijke staat") });
    }
    if (!hasMandatoryValue(bsn)) {
      list.push({ key: "bsn", label: t("Burgerservicenummer (BSN)") });
    }
    return list;
  }, [birthPlace, birthDate, nationalityName, iban, maritalStatusName, bsn, t]);

  const scrollToField = useCallback((key: string) => {
    const y = fieldOffsetsRef.current[key];
    if (typeof y === "number" && scrollRef.current) {
      scrollRef.current.scrollToPosition(0, Math.max(0, y - 24), true);
    }
  }, []);

  useEffect(() => {
    if (initialLoading || !isMedewerker || hasAutoScrolledRef.current) {
      return;
    }

    const order: Array<{ key: string; filled: boolean }> = isPhase2Focus
      ? [
          { key: "birthPlace", filled: hasMandatoryValue(birthPlace) },
          { key: "birthDate", filled: hasMandatoryValue(birthDate) },
          { key: "nationality", filled: hasMandatoryValue(nationalityName) },
          { key: "iban", filled: hasMandatoryValue(iban) },
          { key: "marital", filled: hasMandatoryValue(maritalStatusName) },
          { key: "bsn", filled: hasMandatoryValue(bsn) },
        ]
      : [
          {
            key: "firstName",
            filled: hasMandatoryValue(firstName) || hasMandatoryValue(lastName),
          },
          { key: "email", filled: hasMandatoryValue(email) && isValidEmail(email) },
          { key: "whatsapp", filled: hasMandatoryWhatsapp(whatsappNumber) },
          { key: "address", filled: hasMandatoryValue(address) },
        ];

    const firstMissing = order.find((item) => !item.filled);
    if (!firstMissing) return;

    const timer = setTimeout(() => {
      const y = fieldOffsetsRef.current[firstMissing.key];
      if (typeof y === "number" && scrollRef.current) {
        hasAutoScrolledRef.current = true;
        scrollRef.current.scrollToPosition(0, Math.max(0, y - 24), true);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [
    initialLoading,
    isMedewerker,
    isPhase2Focus,
    firstName,
    lastName,
    email,
    whatsappNumber,
    address,
    birthPlace,
    birthDate,
    nationalityName,
    iban,
    maritalStatusName,
    bsn,
  ]);

  const clearError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSave = async () => {
    const nextErrors: Record<string, string> = {};

    if (isMedewerker && !hasMandatoryValue(firstName) && !hasMandatoryValue(lastName)) {
      nextErrors.firstName = t("Please enter your name");
    }
    if (!email.trim() || !isValidEmail(email)) {
      nextErrors.email = t("Please enter a valid email");
    }
    if (isMedewerker && !hasMandatoryWhatsapp(whatsappNumber)) {
      nextErrors.whatsapp = t("Please enter a valid WhatsApp number");
    }
    if (isMedewerker && !hasMandatoryValue(address)) {
      nextErrors.address = t("Please enter your address");
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      const firstKey = Object.keys(nextErrors)[0];
      const firstMsg = Object.values(nextErrors)[0];
      const y = fieldOffsetsRef.current[firstKey];
      if (typeof y === "number" && scrollRef.current) {
        scrollRef.current.scrollToPosition(0, Math.max(0, y - 24), true);
      }
      setToast({ top: 45, text: firstMsg, type: "error", visible: true });
      return;
    }

    setFieldErrors({});
    setLoading(true);
    try {
      const response = await updateProfileDetails({
        token: verifyToken,
        userId,
        salutation,
        firstName,
        middleName,
        lastName,
        email,
        privateEmail,
        whatsappNumber,
        countryCode,
        phoneNumber,
        phoneCountryCode,
        address,
        birthDate,
        birthPlace,
        nationalityId,
        iban,
        maritalStatusId,
        bsn,
        documentNumber,
        facebookUrl,
        linkedinUrl,
        profileImage,
      });

      if (response?.status) {
        setToast({ top: 45, text: t("Profile updated successfully"), type: "success", visible: true });
        const latestUserData = (await getData("USERDATA")) ?? response;
        if (needsMedewerkerProfileCompletion(latestUserData)) {
          router.replace("/(app)/profile");
        } else if (router.canGoBack()) {
          router.back();
        } else {
          router.replace("/(app)/(tabs)/menu");
        }
      } else {
        setToast({
          top: 45,
          text: response?.message || t("Update failed"),
          type: "error",
          visible: true,
        });
      }
    } catch (error) {
      setToast({
        top: 45,
        text: getApiErrorMessage(error, t("Something went wrong")),
        type: "error",
        visible: true,
      });
    } finally {
      setLoading(false);
    }
  };

  const sheetOptions =
    activeSheet === "salutation"
      ? salutationOptions
      : activeSheet === "nationality"
        ? nationalitySheetOptions
        : activeSheet === "marital"
          ? maritalSheetOptions
          : [];

  const sheetSelectedIds =
    activeSheet === "salutation"
      ? salutation
        ? [salutationOptions.find((o) => o.label === salutation)?.id ?? salutation]
        : []
      : activeSheet === "nationality"
        ? nationalityId
          ? [nationalityId]
          : []
        : activeSheet === "marital"
          ? maritalStatusId
            ? [maritalStatusId]
            : []
          : [];

  if (initialLoading) {
    return (
      <View style={[listScreenStyles.container, styles.centered, { paddingTop: top }]}>
        <ActivityIndicator size="large" color={AppColors.primary} />
      </View>
    );
  }

  return (
    <View style={[listScreenStyles.container, { paddingTop: top }]}>
      <ScreenHeader title={t("Edit Profile")} onBack={() => router.back()} />

      <KeyboardAwareScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.content, { paddingBottom: scrollPadding }]}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable style={styles.avatarWrap} onPress={pickImage}>
          <FallBackImage
            source={
              profileImage?.uri
                ? { uri: profileImage.uri }
                : existingImageUri
                  ? { uri: existingImageUri }
                  : Images.DefaultImage
            }
            style={styles.avatar}
            resizeMode="cover"
          />
          <Text style={styles.changePhoto}>{t("Change photo")}</Text>
        </Pressable>

        {isMedewerker ? (
          (() => {
            const activeMissing = isPhase2Focus
              ? missingPhase2
              : missingPhase1.length > 0
                ? missingPhase1
                : missingPhase2;
            const isPhase1Active = !isPhase2Focus && missingPhase1.length > 0;

            if (activeMissing.length === 0) {
              return (
                <View style={styles.mandatoryNoticeDone}>
                  <Text style={styles.mandatoryNoticeDoneText}>
                    {t("All required fields are filled. Tap Save to continue.")}
                  </Text>
                </View>
              );
            }

            return (
              <View style={styles.mandatoryNotice}>
                <Text style={styles.mandatoryNoticeTitle}>
                  {isPhase1Active
                    ? t("Complete these required fields")
                    : t("Complete these remaining profile fields")}
                </Text>
                <Text style={styles.mandatoryNoticeText}>
                  {t("Tap a field below to jump directly to it:")}
                </Text>
                <View style={styles.missingChipsRow}>
                  {activeMissing.map((item) => (
                    <Pressable
                      key={item.key}
                      style={styles.missingChip}
                      onPress={() => scrollToField(item.key)}
                    >
                      <Text style={styles.missingChipText}>{item.label}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            );
          })()
        ) : null}

        <FormSelectField
          label={t("Aanhef")}
          placeholder={t("Select")}
          value={salutation}
          onPress={() => setActiveSheet("salutation")}
        />

        <View
          onLayout={(e) => {
            fieldOffsetsRef.current.firstName = e.nativeEvent.layout.y;
          }}
          style={
            isMedewerker && !hasMandatoryValue(firstName) && !hasMandatoryValue(lastName)
              ? styles.phase2HighlightWrap
              : undefined
          }
        >
          {isMedewerker && !hasMandatoryValue(firstName) && !hasMandatoryValue(lastName) ? (
            <View style={styles.requiredBadgeRow}>
              <View style={styles.requiredBadge}>
                <Text style={styles.requiredBadgeText}>{t("Required")}</Text>
              </View>
            </View>
          ) : null}
          <AuthInput
            label={t("Voornaam")}
            required={isMedewerker}
            value={firstName}
            onChangeText={(text) => {
              setFirstName(text);
              clearError("firstName");
            }}
            error={fieldErrors.firstName}
          />
        </View>
        <AuthInput label={t("Voorvoegsel")} value={middleName} onChangeText={setMiddleName} />
        <AuthInput
          label={t("Achternaam")}
          value={lastName}
          onChangeText={(text) => {
            setLastName(text);
            clearError("firstName");
          }}
        />
        <View
          onLayout={(e) => {
            fieldOffsetsRef.current.email = e.nativeEvent.layout.y;
          }}
          style={
            isMedewerker && (!hasMandatoryValue(email) || !isValidEmail(email))
              ? styles.phase2HighlightWrap
              : undefined
          }
        >
          {isMedewerker && (!hasMandatoryValue(email) || !isValidEmail(email)) ? (
            <View style={styles.requiredBadgeRow}>
              <View style={styles.requiredBadge}>
                <Text style={styles.requiredBadgeText}>{t("Required")}</Text>
              </View>
            </View>
          ) : null}
          <AuthInput
            label={t("E-mailadres")}
            required={isMedewerker}
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              clearError("email");
            }}
            keyboardType="email-address"
            autoCapitalize="none"
            error={fieldErrors.email}
          />
        </View>
        <AuthInput
          label={t("Prive E-mailadres")}
          value={privateEmail}
          onChangeText={setPrivateEmail}
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <View
          onLayout={(e) => {
            fieldOffsetsRef.current.whatsapp = e.nativeEvent.layout.y;
          }}
          style={[
            styles.phoneField,
            isMedewerker && !hasMandatoryWhatsapp(whatsappNumber)
              ? styles.phase2HighlightWrap
              : null,
          ]}
        >
          {isMedewerker && !hasMandatoryWhatsapp(whatsappNumber) ? (
            <View style={styles.requiredBadgeRow}>
              <View style={styles.requiredBadge}>
                <Text style={styles.requiredBadgeText}>{t("Required")}</Text>
              </View>
            </View>
          ) : null}
          <Text style={authTypography.label}>
            {t("WhatsApp-nummer")}
            {isMedewerker ? <Text style={authTypography.required}> *</Text> : null}
          </Text>
          <CountryPicker
            value={whatsappNumber}
            setValue={(val) => {
              setWhatsappNumber(val);
              clearError("whatsapp");
            }}
            countryCode={countryCode}
            countries={mergedPhoneCountries}
            placeholder={t("Enter whatsapp number")}
            onSelect={(country) => setCountryCode(country.countrycode)}
          />
          {fieldErrors.whatsapp ? (
            <Text style={authTypography.error}>{fieldErrors.whatsapp}</Text>
          ) : null}
        </View>
        <View style={styles.phoneField}>
          <Text style={authTypography.label}>{t("Telefoon")}</Text>
          <CountryPicker
            value={phoneNumber}
            setValue={setPhoneNumber}
            countryCode={phoneCountryCode}
            countries={mergedPhoneCountries}
            placeholder={t("Telefoon")}
            onSelect={(country) => setPhoneCountryCode(country.countrycode)}
          />
        </View>
        <View
          onLayout={(e) => {
            fieldOffsetsRef.current.address = e.nativeEvent.layout.y;
          }}
          style={
            isMedewerker && !hasMandatoryValue(address)
              ? styles.phase2HighlightWrap
              : undefined
          }
        >
          {isMedewerker && !hasMandatoryValue(address) ? (
            <View style={styles.requiredBadgeRow}>
              <View style={styles.requiredBadge}>
                <Text style={styles.requiredBadgeText}>{t("Required")}</Text>
              </View>
            </View>
          ) : null}
          <GooglePlacesField
            label={t("Adres")}
            required={isMedewerker}
            value={address}
            onChangeText={(text) => {
              setAddress(text);
              clearError("address");
            }}
            placeholder={t("Enter address")}
            error={fieldErrors.address}
            containerStyle={{ marginBottom: 0 }}
          />
        </View>
        <View
          onLayout={(e) => {
            fieldOffsetsRef.current.birthPlace = e.nativeEvent.layout.y;
          }}
          style={
            isMedewerker && !hasMandatoryValue(birthPlace)
              ? styles.phase2HighlightWrap
              : undefined
          }
        >
          {isMedewerker && !hasMandatoryValue(birthPlace) ? (
            <View style={styles.requiredBadgeRow}>
              <View style={styles.requiredBadge}>
                <Text style={styles.requiredBadgeText}>{t("Required")}</Text>
              </View>
            </View>
          ) : null}
          <GooglePlacesField
            label={t("Geboorteplaats")}
            required={isMedewerker}
            value={birthPlace}
            onChangeText={setBirthPlace}
            placeholder={t("Enter birth place")}
            types="(cities)"
            containerStyle={{ marginBottom: 0 }}
          />
        </View>

        <View
          onLayout={(e) => {
            fieldOffsetsRef.current.birthDate = e.nativeEvent.layout.y;
          }}
          style={
            isMedewerker && !hasMandatoryValue(birthDate)
              ? styles.phase2HighlightWrap
              : undefined
          }
        >
          {isMedewerker && !hasMandatoryValue(birthDate) ? (
            <View style={styles.requiredBadgeRow}>
              <View style={styles.requiredBadge}>
                <Text style={styles.requiredBadgeText}>{t("Required")}</Text>
              </View>
            </View>
          ) : null}
          <Pressable style={styles.dateField} onPress={() => setDatePickerOpen(true)}>
            <Text style={styles.dateLabel}>
              {t("Geboortedatum")}
              {isMedewerker ? <Text style={styles.requiredStar}> *</Text> : null}
            </Text>
            <Text style={styles.dateValue}>{birthDate || t("Select date")}</Text>
          </Pressable>
        </View>

        {datePickerOpen ? (
          <DateTimePicker
            value={parseDate(birthDate)}
            mode="date"
            display={Platform.OS === "ios" ? "spinner" : "default"}
            onChange={(event: DateTimePickerEvent, date?: Date) => {
              if (Platform.OS === "android") setDatePickerOpen(false);
              if (event.type === "dismissed" || !date) return;
              setBirthDate(formatDate(date));
            }}
          />
        ) : null}

        <View
          onLayout={(e) => {
            fieldOffsetsRef.current.nationality = e.nativeEvent.layout.y;
          }}
          style={
            isMedewerker && !hasMandatoryValue(nationalityName)
              ? styles.phase2HighlightWrap
              : undefined
          }
        >
          {isMedewerker && !hasMandatoryValue(nationalityName) ? (
            <View style={styles.requiredBadgeRow}>
              <View style={styles.requiredBadge}>
                <Text style={styles.requiredBadgeText}>{t("Required")}</Text>
              </View>
            </View>
          ) : null}
          <FormSelectField
            label={t("Nationaliteit")}
            required={isMedewerker}
            placeholder={t("Kies Nationaliteit")}
            value={nationalityName}
            onPress={() => setActiveSheet("nationality")}
          />
        </View>

        <View
          onLayout={(e) => {
            fieldOffsetsRef.current.iban = e.nativeEvent.layout.y;
          }}
          style={
            isMedewerker && !hasMandatoryValue(iban)
              ? styles.phase2HighlightWrap
              : undefined
          }
        >
          {isMedewerker && !hasMandatoryValue(iban) ? (
            <View style={styles.requiredBadgeRow}>
              <View style={styles.requiredBadge}>
                <Text style={styles.requiredBadgeText}>{t("Required")}</Text>
              </View>
            </View>
          ) : null}
          <AuthInput
            label={t("IBAN")}
            required={isMedewerker}
            value={iban}
            onChangeText={setIban}
          />
        </View>

        <View
          onLayout={(e) => {
            fieldOffsetsRef.current.marital = e.nativeEvent.layout.y;
          }}
          style={
            isMedewerker && !hasMandatoryValue(maritalStatusName)
              ? styles.phase2HighlightWrap
              : undefined
          }
        >
          {isMedewerker && !hasMandatoryValue(maritalStatusName) ? (
            <View style={styles.requiredBadgeRow}>
              <View style={styles.requiredBadge}>
                <Text style={styles.requiredBadgeText}>{t("Required")}</Text>
              </View>
            </View>
          ) : null}
          <FormSelectField
            label={t("Burgerlijke staat")}
            required={isMedewerker}
            placeholder={t("Select")}
            value={maritalStatusName}
            onPress={() => setActiveSheet("marital")}
          />
        </View>

        <View
          onLayout={(e) => {
            fieldOffsetsRef.current.bsn = e.nativeEvent.layout.y;
          }}
          style={
            isMedewerker && !hasMandatoryValue(bsn)
              ? styles.phase2HighlightWrap
              : undefined
          }
        >
          {isMedewerker && !hasMandatoryValue(bsn) ? (
            <View style={styles.requiredBadgeRow}>
              <View style={styles.requiredBadge}>
                <Text style={styles.requiredBadgeText}>{t("Required")}</Text>
              </View>
            </View>
          ) : null}
          <AuthInput
            label={t("Burgerservicenummer (BSN) ")}
            required={isMedewerker}
            value={bsn}
            onChangeText={setBsn}
          />
        </View>
        <AuthInput
          label={t("Document nr (ID/Paspoort)")}
          value={documentNumber}
          onChangeText={setDocumentNumber}
        />
        <AuthInput label={t("Facebook")} value={facebookUrl} onChangeText={setFacebookUrl} />
        <AuthInput label={t("LinkedIn")} value={linkedinUrl} onChangeText={setLinkedinUrl} />

        <AuthButton title={t("Save")} onPress={handleSave} disabled={loading} />
      </KeyboardAwareScrollView>

      <SelectionBottomSheet
        visible={activeSheet != null}
        title={
          activeSheet === "salutation"
            ? t("Aanhef")
            : activeSheet === "nationality"
              ? t("Nationaliteit")
              : t("Burgerlijke staat")
        }
        searchPlaceholder={t("Search")}
        confirmText={t("Confirm")}
        options={sheetOptions}
        selectedIds={sheetSelectedIds}
        onClose={() => setActiveSheet(null)}
        onConfirm={(selected) => {
          const item = selected[0];
          if (!item) {
            setActiveSheet(null);
            return;
          }
          if (activeSheet === "salutation") {
            setSalutation(item.label);
          } else if (activeSheet === "nationality") {
            setNationalityId(item.id);
            setNationalityName(item.label);
          } else if (activeSheet === "marital") {
            setMaritalStatusId(item.id);
            setMaritalStatusName(item.label);
          }
          setActiveSheet(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    paddingHorizontal: LIST_UI.screenPadding,
    paddingTop: 16,
    gap: 12,
  },
  avatarWrap: {
    alignItems: "center",
    marginBottom: 8,
  },
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LIST_UI.cardBorder,
  },
  changePhoto: {
    marginTop: 8,
    fontFamily: FONTS.LexendMedium,
    fontSize: 14,
    color: AppColors.primary,
  },
  dateField: {
    borderWidth: 1,
    borderColor: LIST_UI.cardBorder,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: AppColors.white,
  },
  dateLabel: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    color: AppColors.subtitle,
    marginBottom: 4,
  },
  dateValue: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 15,
    color: AppColors.black,
  },
  phoneField: {
    zIndex: 20,
  },
  mandatoryNotice: {
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#F59E0B",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  mandatoryNoticeTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 13,
    color: "#92400E",
  },
  mandatoryNoticeText: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 12,
    lineHeight: 17,
    color: "#92400E",
  },
  mandatoryNoticeDone: {
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#10B981",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  mandatoryNoticeDoneText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 12.5,
    color: "#065F46",
  },
  missingChipsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 2,
  },
  missingChip: {
    backgroundColor: "#FEF3C7",
    borderWidth: 1,
    borderColor: "#F59E0B",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  missingChipText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 11.5,
    color: "#92400E",
  },
  phase2HighlightWrap: {
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#F59E0B",
    borderRadius: 12,
    padding: 10,
  },
  requiredBadgeRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginBottom: 6,
  },
  requiredBadge: {
    backgroundColor: "#FEF3C7",
    borderWidth: 1,
    borderColor: "#F59E0B",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  requiredBadgeText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 11,
    color: "#B45309",
  },
  requiredStar: {
    color: "#EF4444",
    fontFamily: FONTS.LexendMedium,
  },
});
