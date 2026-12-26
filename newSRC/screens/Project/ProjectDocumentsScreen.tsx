import React from "react";
import { StyleSheet, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import ScreenHeader from "../../Components/ScreenHeader";
import ApiFeedback from "../../Components/ApiFeedback";
import { useAppData } from "../../context/AppDataContext";
import { hasPermission } from "../../utils/permissionFlags";
import { useScreenInsets } from "../../utils/screenInsets";
import { CONNECTION_UI } from "../../utils/connectionTheme";
import ProjectFilesSections from "./ProjectFilesSections";
import { firstRouteParam, goBackFromProjectHub } from "./projectHubRoute";

export default function ProjectDocumentsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { permissions } = useAppData();
  const { top, scrollPadding } = useScreenInsets();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const projectId = firstRouteParam(params.id);

  const canReadProjects = hasPermission(permissions, "project_mobile", "read");
  const canReadDocuments = hasPermission(permissions, "project_documents_mobile", "read");

  if (!canReadProjects || !canReadDocuments) {
    return <Redirect href="/(app)/(tabs)/menu" />;
  }

  return (
    <View style={[styles.container, { paddingTop: top }]}>
      <ScreenHeader
        title={t("Project Documents")}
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
          <ProjectFilesSections projectId={projectId} mode="documents" />
        </KeyboardAwareScrollView>
      )}
    </View>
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
});
