import React, { useCallback, useContext, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Image,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import ScreenHeader from "../../Components/ScreenHeader";
import { RegisterBackContext } from "../../constants/GoBackContext";
import { getApiErrorMessage } from "../../utils/validation";
import { useScreenInsets } from "../../utils/screenInsets";
import { Images } from "../../utils/Images";
import DocumentPreviewModal from "./DocumentPreviewModal";
import { styles } from "./styles";
import {
  buildTypeSubtitle,
  getDocumentTypeLabel,
  isExpiredDocument,
  isRequiredDocumentType,
  isUploadedDocumentType,
  resolveDocumentFileType,
  type QuickUploadType,
  type RelatieDocument,
} from "./types";
import {
  extractDocumentApiError,
  fetchDocumentDetails,
  fetchQuickUploadTypes,
  fetchRelatieDocuments,
  isApiSuccess,
  loadDocumentAuthUser,
  parseDocumentDetails,
  parseDocumentTypeCards,
  parseRelatieDocuments,
} from "./uploadDocumentsApi";

export default function UploadDocumentsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const forceUploadTab = params.tab === "upload";
  const { top, scrollPadding } = useScreenInsets();
  const { setToast } = useContext(RegisterBackContext);

  const [types, setTypes] = useState<QuickUploadType[]>([]);
  const [documents, setDocuments] = useState<RelatieDocument[]>([]);
  const [activeTab, setActiveTab] = useState<"documents" | "upload">("upload");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [openingDoc, setOpeningDoc] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [previewVisible, setPreviewVisible] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<RelatieDocument | null>(null);

  const setToastRef = useRef(setToast);
  const tRef = useRef(t);
  const inFlightRef = useRef(false);
  const openingRef = useRef(false);
  const hasInitializedTabRef = useRef(false);

  setToastRef.current = setToast;
  tRef.current = t;

  const load = useCallback(async (isPullRefresh = false) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    if (isPullRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setErrorText("");
    try {
      const userData = await loadDocumentAuthUser();
      const [mobileResult, allResult, docsResult] = await Promise.allSettled([
        fetchQuickUploadTypes(userData, true),
        fetchQuickUploadTypes(userData, false),
        fetchRelatieDocuments(userData),
      ]);

      const mobileTypesRes = mobileResult.status === "fulfilled" ? mobileResult.value : null;
      const allTypesRes = allResult.status === "fulfilled" ? allResult.value : null;
      const docsRes = docsResult.status === "fulfilled" ? docsResult.value : null;

      if (isApiSuccess(mobileTypesRes) || isApiSuccess(allTypesRes)) {
        setTypes(parseDocumentTypeCards(mobileTypesRes, allTypesRes));
      } else {
        setTypes(parseDocumentTypeCards(null, null));
        const msg =
          extractDocumentApiError(mobileTypesRes) ||
          extractDocumentApiError(allTypesRes) ||
          (mobileResult.status === "rejected"
            ? getApiErrorMessage(mobileResult.reason, tRef.current("Something went wrong. Please try again."))
            : "") ||
          tRef.current("Something went wrong. Please try again.");
        setErrorText(msg);
        setToastRef.current({
          visible: true,
          text: msg,
          type: "error",
          top: 45,
        });
      }

      if (isApiSuccess(docsRes)) {
        const parsedDocs = parseRelatieDocuments(docsRes);
        setDocuments(parsedDocs);
        if (!hasInitializedTabRef.current) {
          hasInitializedTabRef.current = true;
          setActiveTab(
            forceUploadTab ? "upload" : parsedDocs.length > 0 ? "documents" : "upload"
          );
        }
      } else if (!hasInitializedTabRef.current) {
        hasInitializedTabRef.current = true;
        setActiveTab("upload");
      }
    } catch (error: any) {
      const apiMsg =
        extractDocumentApiError(error?.response?.data) ||
        getApiErrorMessage(error, tRef.current("Something went wrong. Please try again."));
      setErrorText(apiMsg);
      setToastRef.current({
        visible: true,
        text: apiMsg,
        type: "error",
        top: 45,
      });
    } finally {
      inFlightRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const onRefresh = useCallback(() => {
    load(true);
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const openDocument = useCallback(async (doc: RelatieDocument) => {
    if (openingRef.current || doc?.id == null) return;
    openingRef.current = true;
    setOpeningDoc(true);
    try {
      const userData = await loadDocumentAuthUser();
      const res = await fetchDocumentDetails(userData, doc.id);
      if (!isApiSuccess(res)) {
        const msg =
          extractDocumentApiError(res) ||
          res?.message ||
          tRef.current("Something went wrong. Please try again.");
        setToastRef.current({
          visible: true,
          text: msg,
          type: "error",
          top: 45,
        });
        return;
      }

      const details = parseDocumentDetails(res) || doc;
      const viewUrl = details.view_url || details.shared_link || "";
      if (!viewUrl) {
        setToastRef.current({
          visible: true,
          text: tRef.current("Document not found."),
          type: "error",
          top: 45,
        });
        return;
      }

      setPreviewDoc({ ...details, view_url: viewUrl });
      setPreviewVisible(true);
    } catch (error: any) {
      const apiMsg =
        extractDocumentApiError(error?.response?.data) ||
        getApiErrorMessage(error, tRef.current("Something went wrong. Please try again."));
      setToastRef.current({
        visible: true,
        text: apiMsg,
        type: "error",
        top: 45,
      });
    } finally {
      openingRef.current = false;
      setOpeningDoc(false);
    }
  }, []);

  return (
    <View style={[styles.container, { paddingTop: top }]}>
      <ScreenHeader
        title={t("Upload Documents")}
        onBack={() =>
          router.canGoBack() ? router.back() : router.replace("/(app)/(tabs)/menu")
        }
      />
      <View style={styles.background}>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: scrollPadding }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={["#4E83E7"]}
              tintColor="#4E83E7"
            />
          }
        >
          <View style={styles.introCard}>
            <View style={styles.introRow}>
              <View style={styles.introIconWrap}>
                <Ionicons name="folder-open-outline" size={22} color="#4E83E7" />
              </View>
              <View style={styles.introTexts}>
                <Text style={styles.introTitle}>{t("Upload your documents")}</Text>
                <Text style={styles.introText}>
                  {t(
                    "Select a document type and upload clear photos. Some types need front and back plus an expiry date.",
                  )}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.tabsRow}>
            <TouchableOpacity
              style={[
                styles.tabBtn,
                activeTab === "documents" && styles.tabBtnActive,
              ]}
              activeOpacity={0.85}
              onPress={() => setActiveTab("documents")}
            >
              <Ionicons
                name="document-text-outline"
                size={16}
                color={activeTab === "documents" ? "#4E83E7" : "#64748B"}
              />
              <Text
                style={[
                  styles.tabBtnText,
                  activeTab === "documents" && styles.tabBtnTextActive,
                ]}
              >
                {t("Documents")}
              </Text>
              {documents.length > 0 ? (
                <View
                  style={[
                    styles.tabCountBadge,
                    activeTab === "documents" && styles.tabCountBadgeActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.tabCountText,
                      activeTab === "documents" && styles.tabCountTextActive,
                    ]}
                  >
                    {documents.length}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.tabBtn,
                activeTab === "upload" && styles.tabBtnActive,
              ]}
              activeOpacity={0.85}
              onPress={() => setActiveTab("upload")}
            >
              <Ionicons
                name="cloud-upload-outline"
                size={16}
                color={activeTab === "upload" ? "#4E83E7" : "#64748B"}
              />
              <Text
                style={[
                  styles.tabBtnText,
                  activeTab === "upload" && styles.tabBtnTextActive,
                ]}
              >
                {t("Upload")}
              </Text>
            </TouchableOpacity>
          </View>

          {errorText ? (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle-outline" size={18} color="#DC2626" />
              <Text style={styles.errorBannerText}>{errorText}</Text>
              <TouchableOpacity
                style={styles.errorRetryChip}
                activeOpacity={0.85}
                onPress={() => load(false)}
              >
                <Text style={styles.errorRetryText}>{t("Retry")}</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {activeTab === "upload" ? (
            <>
              {errorText && !types.length ? (
                <View style={styles.sectionCard}>
                  <Text style={styles.emptyText}>{errorText}</Text>
                  <TouchableOpacity style={styles.retryBtn} onPress={() => load(false)}>
                    <Text style={styles.retryBtnText}>{t("Retry")}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {types.map((item) => {
                const required = isRequiredDocumentType(item);
                const uploaded = isUploadedDocumentType(item);
                const expired = isExpiredDocument(item);

                return (
                  <TouchableOpacity
                    key={item.slug || item.type}
                    style={[
                      styles.typeCard,
                      expired
                        ? styles.typeCardExpired
                        : required && !uploaded
                          ? styles.typeCardRequired
                          : uploaded
                            ? styles.typeCardUploaded
                            : null,
                    ]}
                    activeOpacity={0.85}
                    onPress={() =>
                      router.push({
                        pathname: "/(app)/documents/upload",
                        params: { documentType: JSON.stringify(item) },
                      })
                    }
                  >
                    <View style={styles.typeCardLeft}>
                      <View style={styles.typeIconBox}>
                        <Image source={Images.documentlogo} style={styles.typeIcon} />
                      </View>
                      <View style={styles.typeTexts}>
                        <View style={styles.typeTitleRow}>
                          <Text style={styles.typeTitle}>{t(getDocumentTypeLabel(item))}</Text>
                        </View>
                        {(required || uploaded || expired) ? (
                          <View style={styles.badgeRow}>
                            {required ? (
                              <View style={[styles.statusBadge, styles.badgeRequired]}>
                                <Text style={[styles.statusBadgeText, styles.badgeRequiredText]}>
                                  {t("Required")}
                                </Text>
                              </View>
                            ) : null}
                            {expired ? (
                              <View style={[styles.statusBadge, styles.badgeExpired]}>
                                <Text style={[styles.statusBadgeText, styles.badgeExpiredText]}>
                                  {t("Expired")}
                                </Text>
                              </View>
                            ) : uploaded ? (
                              <View style={[styles.statusBadge, styles.badgeUploaded]}>
                                <Text style={[styles.statusBadgeText, styles.badgeUploadedText]}>
                                  {t("Uploaded")}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        ) : null}
                        <Text style={styles.typeSubtitle}>
                          {buildTypeSubtitle(item)
                            .split(" · ")
                            .map((part) => t(part))
                            .join(" · ")}
                        </Text>
                      </View>
                    </View>
                    <Image source={Images.RightIcon} style={styles.rightIcon} />
                  </TouchableOpacity>
                );
              })}
            </>
          ) : (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionTitle}>{t("Uploaded Documents")}</Text>
              {documents.length === 0 ? (
                <View style={styles.emptyStateBox}>
                  <View style={styles.emptyIconCircle}>
                    <Ionicons name="document-outline" size={26} color="#94A3B8" />
                  </View>
                  <Text style={styles.emptyText}>{t("No documents uploaded yet.")}</Text>
                  <TouchableOpacity
                    style={styles.emptyUploadBtn}
                    activeOpacity={0.85}
                    onPress={() => setActiveTab("upload")}
                  >
                    <Ionicons name="cloud-upload-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.emptyUploadBtnText}>{t("Upload")}</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                documents.map((doc) => (
                  <TouchableOpacity
                    key={String(doc.id)}
                    style={styles.docCard}
                    activeOpacity={0.85}
                    onPress={() => openDocument(doc)}
                  >
                    <View style={styles.docCardRow}>
                      <View style={styles.docCardTexts}>
                        <View style={styles.docTitleRow}>
                          <Text style={styles.docTitle}>
                            {doc.filename || doc.type || t("Document")}
                          </Text>
                          {isExpiredDocument(doc) ? (
                            <View style={[styles.statusBadge, styles.badgeExpired]}>
                              <Text style={[styles.statusBadgeText, styles.badgeExpiredText]}>
                                {t("Expired")}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                        {doc.type ? (
                          <Text style={styles.docMeta}>
                            {t(getDocumentTypeLabel({ type: doc.type, slug: "" }))}
                          </Text>
                        ) : null}
                        {doc.expire_date ? (
                          <Text style={styles.docMeta}>
                            {`${t("Expiry Date")}: ${doc.expire_date}`}
                          </Text>
                        ) : null}
                        {doc.status_name ? (
                          <Text style={styles.docMeta}>{doc.status_name}</Text>
                        ) : null}
                        {resolveDocumentFileType(doc) === "pdf" ? (
                          <Text style={styles.docMeta}>{t("PDF")}</Text>
                        ) : null}
                      </View>
                      <Image
                        source={
                          resolveDocumentFileType(doc) === "pdf"
                            ? Images.PdfLogo
                            : Images.RightIcon
                        }
                        style={styles.rightIcon}
                      />
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </View>
          )}
        </ScrollView>
      </View>

      {loading || openingDoc ? (
        <View style={styles.loadingOverlay} pointerEvents="auto">
          <ActivityIndicator size="large" color="#4E83E7" />
        </View>
      ) : null}

      <DocumentPreviewModal
        visible={previewVisible}
        title={previewDoc?.filename || previewDoc?.type || t("Document")}
        imageUri={previewDoc?.view_url || previewDoc?.shared_link}
        downloadUrl={previewDoc?.download_url}
        fileType={resolveDocumentFileType(previewDoc)}
        onClose={() => {
          setPreviewVisible(false);
          setPreviewDoc(null);
        }}
      />
    </View>
  );
}
