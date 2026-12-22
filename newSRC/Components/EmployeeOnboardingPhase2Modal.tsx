import React, { useCallback, useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { usePathname, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { getData } from "../utils/storeData";
import { AppColors } from "../utils/theme";
import {
  getMissingMedewerkerPhase2Fields,
  markDocsPromptSkippedThisLaunch,
  markPhase2SkippedThisLaunch,
  needsDocumentPrompt,
  needsMedewerkerPhase2Prompt,
  PHASE2_FIELD_LABEL_KEYS,
  resetPhase2PromptForSession,
  type Phase2EmployeeField,
} from "../utils/employeeProfileGuard";

export { resetPhase2PromptForSession };

type PromptMode = "extra-profile" | "documents" | null;

export default function EmployeeOnboardingPhase2Modal() {
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useTranslation();

  const [mode, setMode] = useState<PromptMode>(null);
  const [missingFields, setMissingFields] = useState<Phase2EmployeeField[]>([]);
  const [userKey, setUserKey] = useState<string>("default");
  const [docsPending, setDocsPending] = useState(false);

  const checkPrompts = useCallback(async () => {
    try {
      const userData = await getData("USERDATA");
      if (!userData) return;

      const userId = String(
        userData?.data?.user?.id ?? userData?.user?.id ?? "default"
      );

      const needExtra = needsMedewerkerPhase2Prompt(userData);
      const needDocs = needsDocumentPrompt(userData);

      setUserKey(userId);
      setDocsPending(needDocs);

      if (needExtra) {
        setMissingFields(getMissingMedewerkerPhase2Fields(userData));
        setMode("extra-profile");
        return;
      }

      if (needDocs) {
        setMissingFields([]);
        setMode("documents");
        return;
      }

      setMode(null);
    } catch {
      // Ignore storage read errors
    }
  }, []);

  useEffect(() => {
    checkPrompts();
  }, [checkPrompts, pathname]);

  const handleLater = () => {
    if (mode === "extra-profile") {
      markPhase2SkippedThisLaunch(userKey);
      if (docsPending) {
        setMissingFields([]);
        setMode("documents");
      } else {
        setMode(null);
      }
      return;
    }

    if (mode === "documents") {
      markDocsPromptSkippedThisLaunch(userKey);
      setMode(null);
    }
  };

  const handleAddNow = () => {
    if (mode === "extra-profile") {
      markPhase2SkippedThisLaunch(userKey);
      setMode(null);
      router.push({
        pathname: "/(app)/profile/edit",
        params: { onboarding: "phase2" },
      });
      return;
    }

    if (mode === "documents") {
      markDocsPromptSkippedThisLaunch(userKey);
      setMode(null);
      router.push({
        pathname: "/(app)/documents",
        params: { tab: "upload" },
      });
    }
  };

  if (!mode) {
    return null;
  }

  const isDocsMode = mode === "documents";

  return (
    <Modal
      visible={mode != null}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleLater}
    >
      <Pressable style={styles.backdrop} onPress={handleLater}>
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.iconWrap}>
            <Ionicons
              name={isDocsMode ? "document-text-outline" : "person-add-outline"}
              size={28}
              color={AppColors.primary}
            />
          </View>

          <Text style={styles.title}>
            {isDocsMode ? t("Upload your documents") : t("Finish your profile")}
          </Text>
          <Text style={styles.subtitle}>
            {isDocsMode
              ? t(
                  "Please upload your required documents to complete your onboarding. You can also skip this for later."
                )
              : t(
                  "Please complete the remaining relation details below. You can also skip this for later."
                )}
          </Text>

          {!isDocsMode && missingFields.length > 0 ? (
            <View style={styles.fieldsBox}>
              {missingFields.map((field) => (
                <View key={field} style={styles.fieldRow}>
                  <View style={styles.fieldDot} />
                  <Text style={styles.fieldText}>
                    {t(PHASE2_FIELD_LABEL_KEYS[field])}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.actions}>
            <TouchableOpacity
              activeOpacity={0.8}
              style={styles.laterBtn}
              onPress={handleLater}
            >
              <Text style={styles.laterBtnText}>{t("Later")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.addBtn}
              onPress={handleAddNow}
            >
              <Text style={styles.addBtnText}>{t("Add now")}</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.52)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    backgroundColor: AppColors.white,
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 20,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 10,
  },
  iconWrap: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#E8F0FD",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 14,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111827",
    textAlign: "center",
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 19,
    color: "#4B5563",
    textAlign: "center",
    marginBottom: 16,
  },
  fieldsBox: {
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 18,
    gap: 8,
  },
  fieldRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  fieldDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: AppColors.primary,
  },
  fieldText: {
    fontSize: 13.5,
    fontWeight: "500",
    color: "#1F2937",
  },
  actions: {
    flexDirection: "row",
    gap: 10,
  },
  laterBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: "#F3F4F6",
    alignItems: "center",
    justifyContent: "center",
  },
  laterBtnText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#4B5563",
  },
  addBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: AppColors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  addBtnText: {
    fontSize: 14,
    fontWeight: "600",
    color: AppColors.white,
  },
});
