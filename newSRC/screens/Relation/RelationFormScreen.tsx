import React, { useContext, useEffect, useMemo } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Platform,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import BoxIcon from "../../Components/BoxIcon";
import FormSelectField from "../../Components/FormSelectField";
import CountryPicker from "../../Components/Auth/CountryPicker";
import GooglePlacesInput, { type GooglePlacePrediction } from "../../Components/GooglePlacesInput";
import AppDatePickerSheet from "../../Components/AppDatePickerSheet";
import SelectionBottomSheet, { type SheetOption } from "../../Components/SelectionBottomSheet";
import ApiFeedback from "../../Components/ApiFeedback";
import FallBackImage from "../../Components/FallBackImage";
import { RegisterBackContext } from "../../constants/GoBackContext";
import { useAppData } from "../../context/AppDataContext";
import { hasPermission } from "../../utils/permissionFlags";
import {
  findCountryCodeField,
  formatDisplayDate,
  getQuickRelationFieldKind,
  isCompanyLinkField,
  isQuickRelationFieldRequired,
  optionLabel,
  optionValue,
  parseRelationDate,
  toDisplayDate,
  type QuickRelationField,
  type QuickRelationOption,
} from "../../services/relationService";
import { useRelationFormStore } from "../../store/relationFormStore";
import { useAuthStore } from "../../store/authStore";
import { mergeApiCountries, normalizeCallingCode } from "../../utils/countryListHelper";
import { useKeyboardHeight } from "../../utils/screenInsets";
import { Colors } from "../../utils/colors";
import { FONTS } from "../../utils/FONTS";
import { Images } from "../../utils/Images";
import { listScreenStyles } from "../../utils/listScreenStyles";

function toSheetOptions(options: QuickRelationOption[]): SheetOption[] {
  return options
    .map((option) => ({
      id: optionValue(option),
      label: optionLabel(option),
      raw: option,
    }))
    .filter((option) => option.id !== "" || option.label !== "");
}

function fieldIcon(field: QuickRelationField) {
  const kind = getQuickRelationFieldKind(field);
  const name = String(field.name || "").toLowerCase();
  if (kind === "email") return Images.ConnectionMail;
  if (kind === "address") return Images.ConnectionLocation;
  if (kind === "date") return Images.date;
  if (kind === "phone" || kind === "whatsapp") return Images.ConnectionPhone;
  if (name.includes("bedrijf") || name.includes("company")) return Images.BagVector;
  if (name.includes("voornaam") || name.includes("achternaam") || name.includes("name")) {
    return Images.userVector;
  }
  if (kind === "number") return Images.CalendarVector;
  return Images.EditVector;
}

export default function RelationFormScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { permissions } = useAppData();
  const { setToast } = useContext(RegisterBackContext);
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const params = useLocalSearchParams<{
    item?: string;
    category_id?: string;
    popup_text?: string;
    default_country_code?: string;
    is_employee_client?: string;
    is_customer_client?: string;
    is_employee_of_company?: string;
  }>();

  const canReadRelations = hasPermission(permissions, "quick_relations_mobile", "read");
  const canCreateRelations = hasPermission(permissions, "quick_relations_mobile", "create");

  const item = useRelationFormStore((state) => state.item);
  const form = useRelationFormStore((state) => state.form);
  const values = useRelationFormStore((state) => state.values);
  const errors = useRelationFormStore((state) => state.errors);
  const loading = useRelationFormStore((state) => state.loading);
  const submitting = useRelationFormStore((state) => state.submitting);
  const apiError = useRelationFormStore((state) => state.apiError);
  const activeField = useRelationFormStore((state) => state.activeField);
  const dateField = useRelationFormStore((state) => state.dateField);
  const setItemFromParams = useRelationFormStore((state) => state.setItemFromParams);
  const loadForm = useRelationFormStore((state) => state.loadForm);
  const setFieldValue = useRelationFormStore((state) => state.setFieldValue);
  const applyGoogleAddress = useRelationFormStore((state) => state.applyGoogleAddress);
  const setActiveField = useRelationFormStore((state) => state.setActiveField);
  const setDateField = useRelationFormStore((state) => state.setDateField);
  const save = useRelationFormStore((state) => state.save);
  const reset = useRelationFormStore((state) => state.reset);

  const countries = useAuthStore((state) => state.countries);
  const mergedCountries = useMemo(() => mergeApiCountries(countries), [countries]);
  const allowedPhoneCountries = useMemo(() => {
    const raw = form?.options?.countries ?? [];
    if (!raw.length) return mergedCountries;

    const iso2Set = new Set<string>();
    const apiIdSet = new Set<number>();
    const nameSet = new Set<string>();
    const callingSet = new Set<string>();

    const ISO3_TO_ISO2: Record<string, string> = {
      NLD: "NL",
      BEL: "BE",
      DEU: "DE",
      FRA: "FR",
      GBR: "GB",
      IND: "IN",
      SUR: "SR",
      USA: "US",
      LUX: "LU",
      ESP: "ES",
      ITA: "IT",
      POL: "PL",
      AUT: "AT",
      CHE: "CH",
      TUR: "TR",
      MAR: "MA",
    };

    for (const entry of raw) {
      const rec = entry as Record<string, unknown>;
      const rawId = Number(rec?.id ?? rec?.value);
      if (Number.isFinite(rawId) && rawId > 0) apiIdSet.add(rawId);

      const candidates = [rec?.sortcode_2digit, rec?.cca2, rec?.sortcode, rec?.code];
      for (const candidate of candidates) {
        const str = String(candidate ?? "").trim().toUpperCase();
        if (/^[A-Z]{2}$/.test(str)) {
          iso2Set.add(str);
        } else if (ISO3_TO_ISO2[str]) {
          iso2Set.add(ISO3_TO_ISO2[str]);
        }
      }

      const rawCalling = normalizeCallingCode(
        String(rec?.countrycode ?? rec?.country_code ?? rec?.phone_code ?? "")
      );
      if (rawCalling) callingSet.add(rawCalling);

      const rawName = String(rec?.name ?? rec?.label ?? "").trim().toLowerCase();
      if (rawName) nameSet.add(rawName);
    }

    const filtered = mergedCountries.filter((c) => {
      if (c.apiId != null && apiIdSet.has(c.apiId)) return true;
      if (iso2Set.has(String(c.cca2 || "").toUpperCase())) return true;
      if (callingSet.has(normalizeCallingCode(c.countrycode))) return true;
      if (nameSet.has(String(c.name || "").trim().toLowerCase())) return true;
      return false;
    });

    return filtered.length ? filtered : mergedCountries;
  }, [form?.options?.countries, mergedCountries]);

  const allowedCountryCodes = useMemo(() => {
    const raw = form?.options?.countries ?? [];
    if (!raw.length) return [];
    const seen = new Set<string>();
    const codes: string[] = [];
    for (const c of allowedPhoneCountries) {
      const code = String(c.cca2 || "").trim().toUpperCase();
      if (/^[A-Z]{2}$/.test(code) && !seen.has(code)) {
        seen.add(code);
        codes.push(code);
      }
    }
    return codes;
  }, [form?.options?.countries, allowedPhoneCountries]);
  const defaultCountryCode = normalizeCallingCode(item?.default_country_code) || "31";
  const text = (value?: string | null) => {
    const raw = String(value || "").trim();
    return raw ? String(t(raw)) : "";
  };
  const fieldText = (field: QuickRelationField) => {
    if (isCompanyLinkField(field)) return String(t("Company (Relaties)"));
    return text(field.label || field.name);
  };
  const screenTitle = text(item?.popup_text || item?.title) || t("Relation");
  const itemId = item?.id;
  const badge = text(item?.category_name || item?.relation_type_name);

  const visibleFields = useMemo(() => {
    const fields = (form?.fields ?? []).filter(
      (field) => getQuickRelationFieldKind(field) !== "hidden"
    );
    const companyFields = fields.filter((field) => isCompanyLinkField(field));
    const otherFields = fields.filter((field) => !isCompanyLinkField(field));
    return [...companyFields, ...otherFields];
  }, [form]);
  const selectedSheetField = visibleFields.find((field) => field.name === activeField);
  const selectedSheetOptions = toSheetOptions(
    selectedSheetField?.options_key ? form?.options?.[selectedSheetField.options_key] ?? [] : []
  ).map((option) => ({
    ...option,
    label: text(option.label),
  }));

  const screenHeight = Dimensions.get("screen").height;
  const windowHeight = Dimensions.get("window").height;
  const windowAlreadyShrunk = Platform.OS === "android" && screenHeight - windowHeight > 80;
  const keyboardLift = windowAlreadyShrunk ? 0 : keyboardHeight;

  useEffect(() => {
    setItemFromParams({
      item: Array.isArray(params.item) ? params.item[0] : params.item,
      category_id: Array.isArray(params.category_id) ? params.category_id[0] : params.category_id,
      popup_text: Array.isArray(params.popup_text) ? params.popup_text[0] : params.popup_text,
      default_country_code: Array.isArray(params.default_country_code)
        ? params.default_country_code[0]
        : params.default_country_code,
      is_employee_client: Array.isArray(params.is_employee_client)
        ? params.is_employee_client[0]
        : params.is_employee_client,
      is_customer_client: Array.isArray(params.is_customer_client)
        ? params.is_customer_client[0]
        : params.is_customer_client,
      is_employee_of_company: Array.isArray(params.is_employee_of_company)
        ? params.is_employee_of_company[0]
        : params.is_employee_of_company,
    });
  }, [
    params.item,
    params.category_id,
    params.popup_text,
    params.default_country_code,
    params.is_employee_client,
    params.is_customer_client,
    params.is_employee_of_company,
    setItemFromParams,
  ]);

  useEffect(() => {
    if (itemId == null || itemId === "") return;
    void loadForm();
  }, [itemId, loadForm]);

  useEffect(() => {
    return () => reset();
  }, [reset]);

  if (!canReadRelations || !canCreateRelations) {
    return <Redirect href="/(app)/(tabs)/menu" />;
  }

  const handleSave = async () => {
    if (!canCreateRelations) return;
    const result = await save();
    if (result.ok) {
      setToast({
        top: 45,
        text: result.userCreated ? t("User created. A welcome email was sent.") : result.message,
        type: "success",
        visible: true,
      });
      router.back();
      return;
    }
    if (result.reason === "validation") return;
    setToast({
      top: 45,
      text: result.message,
      type: "error",
      visible: true,
    });
  };

  const showFieldInfo = (field: QuickRelationField) => {
    const message = field.info?.trim();
    if (!message) return;
    Alert.alert(fieldText(field), text(message));
  };

  const renderLabel = (field: QuickRelationField) => (
    <View style={styles.labelRow}>
      <Text style={styles.label}>
        {fieldText(field)}
        {isQuickRelationFieldRequired(field) ? <Text style={styles.required}> *</Text> : null}
      </Text>
      {field.info?.trim() ? (
        <Pressable onPress={() => showFieldInfo(field)} hitSlop={8} accessibilityRole="button">
          <Ionicons name="information-circle-outline" size={18} color={Colors.primary} />
        </Pressable>
      ) : null}
    </View>
  );

  const renderPhoneField = (field: QuickRelationField, kind: "phone" | "whatsapp") => {
    const countryField = findCountryCodeField(form?.fields ?? [], field.name);
    const rawCountryCode =
      normalizeCallingCode(countryField ? values[countryField.name] : defaultCountryCode) ||
      defaultCountryCode;
    const isCodeAllowed = allowedPhoneCountries.some(
      (c) => normalizeCallingCode(c.countrycode) === rawCountryCode
    );
    const countryCode = isCodeAllowed
      ? rawCountryCode
      : normalizeCallingCode(allowedPhoneCountries[0]?.countrycode) || rawCountryCode;

    const isCompanyRelation = Number(item?.category_id) === 1;

    return (
      <View key={field.name} style={styles.fieldWrapper}>
        {renderLabel(field)}
        <CountryPicker
          value={values[field.name] || ""}
          setValue={(text) => setFieldValue(field.name, text)}
          countryCode={countryCode}
          countries={allowedPhoneCountries}
          autoPrefixNlMobile={!(isCompanyRelation && kind === "phone")}
          placeholder={kind === "whatsapp" ? t("Enter whatsapp number") : t("Enter phone number")}
          containerStyle={[styles.phoneBox, errors[field.name] ? styles.errorBorder : null]}
          onSelect={(country) => {
            if (countryField) setFieldValue(countryField.name, country.countrycode);
          }}
        />
        {errors[field.name] ? <Text style={styles.errorText}>{errors[field.name]}</Text> : null}
      </View>
    );
  };

  const renderField = (field: QuickRelationField) => {
    const kind = getQuickRelationFieldKind(field);
    const required = isQuickRelationFieldRequired(field);
    const label = fieldText(field);
    const value = values[field.name] || "";
    const error = errors[field.name];
    const icon = fieldIcon(field);

    if (kind === "whatsapp" || kind === "phone") {
      return renderPhoneField(field, kind);
    }

    if (kind === "address") {
      return (
        <View key={field.name} style={styles.fieldWrapper}>
          {renderLabel(field)}
          <GooglePlacesInput
            value={value}
            onChangeText={(next) => setFieldValue(field.name, next)}
            onSelect={(place: GooglePlacePrediction) => {
              void applyGoogleAddress(field.name, place);
            }}
            placeholder={t("Enter address")}
            showIcon
            countryCodes={allowedCountryCodes}
            inputContainerStyle={[styles.inputWithIcon, error ? styles.errorBorder : null]}
          />
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
        </View>
      );
    }

    if (kind === "select") {
      const options = toSheetOptions(form?.options?.[field.options_key || ""] ?? []);
      const selected = options.find((option) => String(option.id) === value);
      const info = field.info?.trim() || "";
      return (
        <FormSelectField
          key={field.name}
          label={label}
          required={required}
          placeholder={t("Select")}
          value={text(selected?.label)}
          error={error}
          info={info}
          onInfoPress={() => showFieldInfo(field)}
          onPress={() => {
            if (!options.length && info) {
              showFieldInfo(field);
              return;
            }
            setActiveField(field.name);
          }}
        />
      );
    }

    if (kind === "date") {
      return (
        <View key={field.name} style={styles.fieldWrapper}>
          {renderLabel(field)}
          <Pressable
            style={[styles.inputWithIcon, error ? styles.errorBorder : null]}
            onPress={() => setDateField(field.name)}
          >
            <FallBackImage source={Images.date} style={styles.fieldIcon} resizeMode="contain" />
            <Text style={[styles.inputField, !value && styles.placeholder]}>
              {value ? toDisplayDate(value) : t("Select date")}
            </Text>
          </Pressable>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
        </View>
      );
    }

    const isYear =
      kind === "number" &&
      (field.name.toLowerCase().includes("year") || field.name.toLowerCase().includes("jaar"));

    return (
      <View key={field.name} style={styles.fieldWrapper}>
        {renderLabel(field)}
        <View style={[styles.inputWithIcon, error ? styles.errorBorder : null]}>
          <FallBackImage source={icon} style={styles.fieldIcon} resizeMode="contain" />
          <TextInput
            style={styles.inputField}
            value={value}
            onChangeText={(text) => {
              if (kind === "number") {
                setFieldValue(field.name, text.replace(/[^0-9]/g, "").slice(0, isYear ? 4 : 12));
                return;
              }
              setFieldValue(field.name, text);
            }}
            placeholder={label}
            placeholderTextColor={Colors.placeholder}
            keyboardType={kind === "email" ? "email-address" : kind === "number" ? "number-pad" : "default"}
            autoCapitalize={kind === "email" ? "none" : "sentences"}
            autoCorrect={false}
            autoComplete={kind === "email" ? "email" : "off"}
            multiline={false}
            numberOfLines={1}
            textAlignVertical="center"
            underlineColorAndroid="transparent"
          />
        </View>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={Colors.white} />
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <BoxIcon Icon={Images.BackIcon} onPress={() => router.back()} />
        <Text style={styles.headerTitle} numberOfLines={1}>
          {screenTitle}
        </Text>
        {badge ? (
          <View style={styles.statusBadge}>
            <Text style={styles.statusBadgeText} numberOfLines={1}>
              {badge}
            </Text>
          </View>
        ) : (
          <View style={styles.headerSpacer} />
        )}
      </View>

      {loading ? (
        <ApiFeedback loading />
      ) : apiError && !form ? (
        <ApiFeedback error={apiError} onRetry={loadForm} />
      ) : (
        <>
          <View style={styles.body}>
            <KeyboardAwareScrollView
              style={styles.content}
              contentContainerStyle={styles.contentContainer}
              enableOnAndroid
              enableAutomaticScroll
              extraScrollHeight={Platform.OS === "ios" ? 20 : 100}
              keyboardOpeningTime={180}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {visibleFields.map(renderField)}
            </KeyboardAwareScrollView>
          </View>

          <View
            style={[
              styles.footer,
              {
                paddingBottom: Math.max(insets.bottom, 12),
                marginBottom: keyboardLift,
              },
            ]}
          >
            <TouchableOpacity
              style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
              onPress={() => {
                void handleSave();
              }}
              disabled={submitting || !form}
            >
              {submitting ? (
                <ActivityIndicator color={Colors.white} size="small" />
              ) : (
                <Text style={styles.submitBtnText}>{t("Save")}</Text>
              )}
            </TouchableOpacity>
          </View>
        </>
      )}

      <SelectionBottomSheet
        visible={Boolean(selectedSheetField)}
        title={selectedSheetField ? fieldText(selectedSheetField) : t("Select")}
        searchPlaceholder={t("Search")}
        confirmText={t("Done")}
        options={selectedSheetOptions}
        selectedIds={selectedSheetField ? [values[selectedSheetField.name] || ""] : []}
        onClose={() => setActiveField(null)}
        onConfirm={(selected) => {
          if (selectedSheetField) {
            setFieldValue(selectedSheetField.name, selected[0] ? String(selected[0].id) : "");
          }
          setActiveField(null);
        }}
      />
      <AppDatePickerSheet
        visible={Boolean(dateField)}
        value={parseRelationDate(dateField ? values[dateField] || "" : "")}
        onConfirm={(date) => {
          if (dateField) setFieldValue(dateField, formatDisplayDate(date));
          setDateField(null);
        }}
        onClose={() => setDateField(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.white,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 15,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.white,
    zIndex: 20,
    elevation: 4,
  },
  headerTitle: {
    flex: 1,
    fontSize: 15,
    fontFamily: FONTS.OutfitSemiBold,
    color: Colors.black,
    marginLeft: 10,
  },
  headerSpacer: {
    width: 40,
  },
  statusBadge: {
    ...listScreenStyles.statusBadge,
    backgroundColor: Colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: 130,
  },
  statusBadgeText: {
    color: Colors.white,
    fontSize: 12,
    fontFamily: FONTS.OutfitSemiBold,
    textAlign: "center",
  },
  body: {
    flex: 1,
    backgroundColor: Colors.white,
  },
  content: {
    flex: 1,
    paddingHorizontal: 15,
    paddingTop: 15,
  },
  contentContainer: {
    gap: 18,
    paddingBottom: 30,
    flexGrow: 0,
  },
  fieldWrapper: {
    gap: 8,
    flexGrow: 0,
    flexShrink: 0,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  label: {
    fontSize: 14,
    fontFamily: FONTS.OutfitSemiBold,
    color: Colors.black,
  },
  required: {
    color: Colors.dicline,
  },
  inputWithIcon: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    paddingHorizontal: 14,
    height: 50,
    backgroundColor: Colors.white,
    overflow: "hidden",
  },
  phoneBox: {
    borderRadius: 8,
    borderColor: Colors.border,
  },
  fieldIcon: {
    width: 16,
    height: 16,
    tintColor: Colors.placeholder,
  },
  inputField: {
    flex: 1,
    height: 50,
    fontSize: 14,
    fontFamily: FONTS.OutfitMedium,
    color: Colors.black,
    padding: 0,
    margin: 0,
    includeFontPadding: false,
  },
  placeholder: {
    color: Colors.placeholder,
    fontFamily: FONTS.OutfitRegular,
  },
  errorBorder: {
    borderColor: Colors.dicline,
  },
  errorText: {
    fontSize: 12,
    fontFamily: FONTS.OutfitRegular,
    color: Colors.dicline,
  },
  footer: {
    paddingHorizontal: 15,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.white,
  },
  submitBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingVertical: 16,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 52,
  },
  submitBtnDisabled: {
    opacity: 0.85,
  },
  submitBtnText: {
    color: Colors.white,
    fontSize: 16,
    fontFamily: FONTS.OutfitSemiBold,
  },
});
