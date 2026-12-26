export type ProjectHubSection =
  | "contacts"
  | "documents"
  | "photos"
  | "forms"
  | "tasks"
  | "tickets"
  | "activity";

export const PROJECT_HUB_ROUTES: Record<
  ProjectHubSection,
  | "/(app)/projects/contacts"
  | "/(app)/projects/documents"
  | "/(app)/projects/project-photos"
  | "/(app)/projects/forms"
  | "/(app)/projects/project-tasks"
  | "/(app)/projects/project-tickets"
  | "/(app)/projects/project-activity"
> = {
  contacts: "/(app)/projects/contacts",
  documents: "/(app)/projects/documents",
  photos: "/(app)/projects/project-photos",
  forms: "/(app)/projects/forms",
  tasks: "/(app)/projects/project-tasks",
  tickets: "/(app)/projects/project-tickets",
  activity: "/(app)/projects/project-activity",
};

export function firstRouteParam(value?: string | string[]) {
  const raw = Array.isArray(value) ? value[0] : value;
  return String(raw ?? "").trim();
}

export function readHubProjectId(params?: {
  id?: string | string[];
  projectId?: string | string[];
}) {
  return firstRouteParam(params?.projectId) || firstRouteParam(params?.id);
}

export function goBackFromProjectHub(
  router: {
    canGoBack: () => boolean;
    back: () => void;
    replace: (href: any) => void;
  },
  projectId: string
) {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  if (projectId) {
    router.replace({
      pathname: "/(app)/projects/[id]",
      params: { id: projectId },
    });
    return;
  }
  router.replace("/(app)/projects");
}
