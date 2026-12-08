import { Keyboard, Platform } from "react-native";

export type TicketFileAsset = {
  uri: string;
  name: string;
  type: string;
  file_extension?: string;
};

type PickResult =
  | { ok: true; assets: TicketFileAsset[] }
  | { ok: false; reason: "cancelled" | "permission" | "unavailable" | "error" };

function guessExtension(name: string, mimeType?: string | null) {
  const fromName = name.includes(".") ? name.split(".").pop()?.toLowerCase() : "";
  if (fromName) return fromName;
  if (!mimeType) return "jpg";
  if (mimeType.includes("pdf")) return "pdf";
  if (mimeType.includes("png")) return "png";
  if (mimeType.includes("webp")) return "webp";
  return "jpg";
}

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** Always drop keyboard before native pickers — iOS keeps it up after gallery otherwise. */
export function dismissAppKeyboard() {
  try {
    Keyboard.dismiss();
  } catch {
    // ignore
  }
}

function askAddAnotherPhoto(): Promise<boolean> {
  return new Promise((resolve) => {
    // Lazy require keeps this util free of top-level RN cycles.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Alert } = require("react-native") as typeof import("react-native");
    Alert.alert("Camera", "Add another photo?", [
      { text: "No", style: "cancel", onPress: () => resolve(false) },
      { text: "Yes", onPress: () => resolve(true) },
    ]);
  });
}

function toAssets(
  assets: Array<{ uri: string; mimeType?: string | null; fileName?: string | null }>,
  prefix: string
): TicketFileAsset[] {
  return assets.map((asset, index) => {
    const name = asset.fileName || `${prefix}_${Date.now()}_${index}.jpg`;
    return {
      uri: asset.uri,
      name,
      type: asset.mimeType ?? "image/jpeg",
      file_extension: guessExtension(name, asset.mimeType),
    };
  });
}

/**
 * Wait after closing RN Modal before opening camera/gallery.
 * Opening ImagePicker while a Modal is still mounted freezes iOS.
 */
export async function waitForModalSettled(extraMs = 0) {
  dismissAppKeyboard();
  await delay((Platform.OS === "ios" ? 280 : 120) + extraMs);
}

export async function pickTicketCamera(): Promise<PickResult> {
  try {
    dismissAppKeyboard();
    const ImagePicker = await import("expo-image-picker");
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { ok: false, reason: "permission" };

    const collected: TicketFileAsset[] = [];
    let keepCapturing = true;

    while (keepCapturing) {
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.7,
        allowsEditing: false,
        exif: false,
      });

      if (result.canceled || !result.assets?.length) {
        break;
      }

      collected.push(...toAssets(result.assets, "camera"));

      // Camera UI must fully dismiss before Alert — otherwise iOS can freeze.
      await delay(Platform.OS === "ios" ? 500 : 250);
      keepCapturing = await askAddAnotherPhoto();
      if (keepCapturing) {
        await delay(Platform.OS === "ios" ? 300 : 150);
      }
    }

    dismissAppKeyboard();
    if (!collected.length) return { ok: false, reason: "cancelled" };
    return { ok: true, assets: collected };
  } catch (error) {
    dismissAppKeyboard();
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("ExponentImagePicker") || message.includes("native module")) {
      return { ok: false, reason: "unavailable" };
    }
    return { ok: false, reason: "error" };
  }
}

export async function pickTicketGallery(): Promise<PickResult> {
  try {
    dismissAppKeyboard();
    const ImagePicker = await import("expo-image-picker");
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) return { ok: false, reason: "permission" };

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.7,
      allowsMultipleSelection: true,
      allowsEditing: false,
      exif: false,
    });

    dismissAppKeyboard();

    if (result.canceled || !result.assets?.length) {
      return { ok: false, reason: "cancelled" };
    }

    return { ok: true, assets: toAssets(result.assets, "gallery") };
  } catch (error) {
    dismissAppKeyboard();
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes("ExponentImagePicker") || message.includes("native module")) {
      return { ok: false, reason: "unavailable" };
    }
    return { ok: false, reason: "error" };
  }
}

export async function pickTicketDocuments(): Promise<PickResult> {
  try {
    dismissAppKeyboard();
    const DocumentPicker = await import("expo-document-picker");
    const result = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "application/msword", "image/*"],
      multiple: true,
      copyToCacheDirectory: true,
    });

    dismissAppKeyboard();

    if (result.canceled || !result.assets?.length) {
      return { ok: false, reason: "cancelled" };
    }

    return {
      ok: true,
      assets: result.assets.map((asset, index) => {
        const name = asset.name || `document_${Date.now()}_${index}`;
        return {
          uri: asset.uri,
          name,
          type: asset.mimeType ?? "application/octet-stream",
          file_extension: guessExtension(name, asset.mimeType),
        };
      }),
    };
  } catch {
    dismissAppKeyboard();
    return { ok: false, reason: "error" };
  }
}
