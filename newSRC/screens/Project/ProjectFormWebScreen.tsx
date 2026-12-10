import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import ScreenHeader from "../../Components/ScreenHeader";
import {
  buildProjectFormCreateUrl,
  buildProjectFormEditUrl,
  fetchProjectFormSubmissions,
  fetchProjectFormTypes,
  takePendingFormWebUrl,
} from "../../services/projectFormService";
import { useScreenInsets } from "../../utils/screenInsets";
import { AppColors } from "../../utils/theme";
import { FONTS } from "../../utils/FONTS";
import { CONNECTION_UI } from "../../utils/connectionTheme";

function firstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function isProjectFormSavedMessage(raw: string) {
  try {
    const data = JSON.parse(String(raw || "").trim());
    return data?.type === "project_form_saved";
  } catch {
    return false;
  }
}

function decodeMaybe(value: string) {
  if (!value) return "";
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default function ProjectFormWebScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { top, bottom } = useScreenInsets();
  const params = useLocalSearchParams<{
    url?: string;
    title?: string;
    projectId?: string;
    formId?: string;
    submissionId?: string;
  }>();

  const title = String(firstParam(params.title) || t("Form")).trim();
  const projectId = String(firstParam(params.projectId) || "").trim();
  const formId = String(firstParam(params.formId) || "").trim();
  const submissionId = String(firstParam(params.submissionId) || "").trim();
  const paramUrl = decodeMaybe(String(firstParam(params.url) || "").trim());

  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [resolving, setResolving] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const resolveUrl = useCallback(async () => {
    setResolving(true);
    setLoadFailed(false);

    const pending = takePendingFormWebUrl();
    if (pending && /^https?:\/\//i.test(pending)) {
      setResolvedUrl(pending);
      setResolving(false);
      return;
    }

    if (paramUrl && /^https?:\/\//i.test(paramUrl)) {
      setResolvedUrl(paramUrl);
      setResolving(false);
      return;
    }

    if (!projectId || !formId) {
      setResolvedUrl(null);
      setResolving(false);
      return;
    }

    try {
      const [types, submissions] = await Promise.all([
        fetchProjectFormTypes(projectId),
        submissionId ? fetchProjectFormSubmissions(projectId) : Promise.resolve([]),
      ]);
      const form = types.find((item) => String(item.id) === String(formId));
      if (!form) {
        setResolvedUrl(null);
        return;
      }
      if (submissionId) {
        const submission = submissions.find(
          (item) => String(item.id) === String(submissionId)
        );
        setResolvedUrl(
          submission ? buildProjectFormEditUrl(form, projectId, submission) : null
        );
      } else {
        setResolvedUrl(buildProjectFormCreateUrl(form, projectId));
      }
    } catch {
      setResolvedUrl(null);
    } finally {
      setResolving(false);
    }
  }, [formId, paramUrl, projectId, submissionId]);

  useEffect(() => {
    void resolveUrl();
  }, [resolveUrl]);

  const safeUrl = useMemo(
    () => (resolvedUrl && /^https?:\/\//i.test(resolvedUrl) ? resolvedUrl : null),
    [resolvedUrl]
  );

  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, [router]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      if (isProjectFormSavedMessage(event.nativeEvent.data)) {
        onBack();
      }
    },
    [onBack]
  );

  return (
    <View style={[styles.container, { paddingTop: top }]}>
      <ScreenHeader title={title} onBack={onBack} compact />

      <View style={[styles.body, { paddingBottom: Math.max(bottom, 8) }]}>
        {resolving ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={AppColors.primary} />
          </View>
        ) : !safeUrl ? (
          <View style={styles.center}>
            <Text style={styles.errorTitle}>{t("Form not available")}</Text>
            <Text style={styles.errorHint}>
              {t("Form URL is missing for this template")}
            </Text>
          </View>
        ) : loadFailed ? (
          <View style={styles.center}>
            <Text style={styles.errorTitle}>{t("Form not available")}</Text>
            <Text style={styles.errorHint}>{t("Something went wrong")}</Text>
            <Text style={styles.retry} onPress={() => void resolveUrl()}>
              {t("Retry")}
            </Text>
          </View>
        ) : (
          <>
            <WebView
              source={{ uri: safeUrl }}
              style={styles.webview}
              startInLoadingState
              onLoadStart={() => setLoading(true)}
              onLoadEnd={() => setLoading(false)}
              onError={() => {
                setLoading(false);
                setLoadFailed(true);
              }}
              onMessage={handleMessage}
              // Do NOT treat subresource HTTP errors as fatal — that hid the form.
              javaScriptEnabled
              domStorageEnabled
              sharedCookiesEnabled
              thirdPartyCookiesEnabled
              setSupportMultipleWindows={false}
              allowsInlineMediaPlayback
              mediaPlaybackRequiresUserAction={false}
              automaticallyAdjustContentInsets={false}
              contentInsetAdjustmentBehavior="never"
              nestedScrollEnabled
              originWhitelist={["https://*", "http://*"]}
              mixedContentMode="always"
            />
            {loading ? (
              <View style={styles.loader} pointerEvents="none">
                <ActivityIndicator size="large" color={AppColors.primary} />
              </View>
            ) : null}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: CONNECTION_UI.pageBackground,
  },
  body: {
    flex: 1,
    backgroundColor: AppColors.white,
    overflow: "hidden",
  },
  webview: {
    flex: 1,
    backgroundColor: AppColors.white,
  },
  loader: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.72)",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 8,
  },
  errorTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 16,
    color: AppColors.black,
  },
  errorHint: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 13,
    color: AppColors.subtitle,
    textAlign: "center",
  },
  retry: {
    marginTop: 10,
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.primary,
  },
});
