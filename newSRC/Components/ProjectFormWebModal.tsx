import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { useTranslation } from "react-i18next";
import { useScreenInsets } from "../utils/screenInsets";
import { AppColors } from "../utils/theme";
import { FONTS } from "../utils/FONTS";
import { Colors } from "../utils/colors";

type Props = {
  visible: boolean;
  url?: string | null;
  title?: string;
  onClose: () => void;
};

function isProjectFormSavedMessage(raw: string) {
  try {
    const data = JSON.parse(String(raw || "").trim());
    return data?.type === "project_form_saved";
  } catch {
    return false;
  }
}

/** Same pattern as ERP-PORTAAL-PROJECTS-EXPO WebViewForm — modal + https URL. */
export default function ProjectFormWebModal({
  visible,
  url,
  title,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const { top, bottom } = useScreenInsets();
  const [loading, setLoading] = useState(true);

  const safeUrl = useMemo(() => {
    const value = String(url || "").trim();
    return /^https?:\/\//i.test(value) ? value : null;
  }, [url]);

  useEffect(() => {
    if (visible) setLoading(true);
  }, [visible, safeUrl]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      // Backend posts: { "type": "project_form_saved", "success": true }
      if (isProjectFormSavedMessage(event.nativeEvent.data)) {
        onClose();
      }
    },
    [onClose]
  );

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[styles.overlay, { paddingTop: top + 8, paddingBottom: Math.max(bottom, 8) }]}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title} numberOfLines={1}>
              {title || t("Form")}
            </Text>
            <Pressable style={styles.closeBtn} onPress={onClose} hitSlop={8}>
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </View>

          {!safeUrl ? (
            <View style={styles.center}>
              <Text style={styles.errorText}>{t("Form not available")}</Text>
            </View>
          ) : (
            <View style={styles.webWrap}>
              <WebView
                source={{ uri: safeUrl }}
                style={styles.webview}
                startInLoadingState
                onLoadStart={() => setLoading(true)}
                onLoadEnd={() => setLoading(false)}
                onMessage={handleMessage}
                javaScriptEnabled
                domStorageEnabled
                sharedCookiesEnabled
                thirdPartyCookiesEnabled
                setSupportMultipleWindows={false}
                originWhitelist={["https://*", "http://*"]}
                mixedContentMode="always"
              />
              {loading ? (
                <View style={styles.loader} pointerEvents="none">
                  <ActivityIndicator size="large" color={AppColors.primary} />
                </View>
              ) : null}
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: 12,
  },
  sheet: {
    flex: 1,
    backgroundColor: Colors.white,
    borderRadius: 10,
    overflow: "hidden",
  },
  header: {
    minHeight: 48,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#F3F5F7",
    borderBottomWidth: 1,
    borderBottomColor: "#E5EAF0",
  },
  title: {
    flex: 1,
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 15,
    color: AppColors.black,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: Colors.dicline,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: {
    color: Colors.white,
    fontSize: 22,
    lineHeight: 24,
    fontFamily: FONTS.OutfitBold,
  },
  webWrap: {
    flex: 1,
  },
  webview: {
    flex: 1,
    backgroundColor: Colors.white,
  },
  loader: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.7)",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  errorText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 14,
    color: AppColors.subtitle,
    textAlign: "center",
  },
});
