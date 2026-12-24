type PromptState = {
  mode: "available" | "ready";
  storeVersion?: string;
  force: boolean;
};

export function usePlayStoreInAppUpdate() {
  return {
    prompt: null as PromptState | null,
    storeName: "Play Store" as "Play Store" | "App Store",
    currentVersion: "",
    loading: false,
    confirmPrompt: async () => {},
    dismissPrompt: () => {},
  };
}
