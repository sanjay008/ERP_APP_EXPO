import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  PanResponder,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { requireOptionalNativeModule } from "expo";
import { File, Paths } from "expo-file-system";
import { useTranslation } from "react-i18next";
import { useScreenInsets } from "../utils/screenInsets";
import { AppColors } from "../utils/theme";
import { FONTS } from "../utils/FONTS";

export type CroppedPhotoResult = {
  uri: string;
  name: string;
  type: string;
};

type Props = {
  visible: boolean;
  imageUri?: string | null;
  fileName?: string | null;
  saving?: boolean;
  onCancel: () => void;
  onSave: (result: CroppedPhotoResult) => void | Promise<void>;
};

type Rect = { x: number; y: number; w: number; h: number };
type AspectKey = "free" | "1:1" | "4:3" | "16:9";
type DragMode =
  | "none"
  | "move"
  | "tl"
  | "tr"
  | "bl"
  | "br"
  | "top"
  | "bottom"
  | "left"
  | "right";

const MIN_CROP = 56;
const STAGE_PAD = 24;
const CORNER_HIT = 42;
const EDGE_HIT = 28;

type ImageManipulatorModule = {
  manipulateAsync: (
    uri: string,
    actions?: Array<
      | { rotate: number }
      | { crop: { originX: number; originY: number; width: number; height: number } }
    >,
    saveOptions?: { compress?: number; format?: string }
  ) => Promise<{ uri: string; width: number; height: number }>;
  SaveFormat: { JPEG: string };
};

let cachedManipulator: ImageManipulatorModule | null | undefined;

async function getImageManipulator(): Promise<ImageManipulatorModule | null> {
  if (cachedManipulator !== undefined) return cachedManipulator;
  try {
    if (!requireOptionalNativeModule("ExpoImageManipulator")) {
      cachedManipulator = null;
      return null;
    }
    const loaded = (await import("expo-image-manipulator")) as ImageManipulatorModule;
    cachedManipulator = loaded;
    return cachedManipulator;
  } catch {
    cachedManipulator = null;
    return null;
  }
}

function getImageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(
      uri,
      (width, height) => {
        if (width > 0 && height > 0) {
          resolve({ width, height });
          return;
        }
        reject(new Error("Invalid image size"));
      },
      reject
    );
  });
}

function ensureJpgName(name?: string | null) {
  const clean = String(name || `cropped_${Date.now()}.jpg`).trim();
  const base = clean.replace(/\.[^.]+$/, "");
  return `${base || `cropped_${Date.now()}`}.jpg`;
}

function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

function aspectRatioValue(key: AspectKey): number | null {
  if (key === "1:1") return 1;
  if (key === "4:3") return 4 / 3;
  if (key === "16:9") return 16 / 9;
  return null;
}

function detectDragMode(tx: number, ty: number, rect: Rect): DragMode {
  const left = rect.x;
  const right = rect.x + rect.w;
  const top = rect.y;
  const bottom = rect.y + rect.h;

  // 1. Check 4 corners first (pick closest within CORNER_HIT)
  const corners: { mode: DragMode; cx: number; cy: number }[] = [
    { mode: "tl", cx: left, cy: top },
    { mode: "tr", cx: right, cy: top },
    { mode: "bl", cx: left, cy: bottom },
    { mode: "br", cx: right, cy: bottom },
  ];
  let bestCorner: DragMode = "none";
  let bestDist = CORNER_HIT;
  for (const c of corners) {
    const d = Math.hypot(tx - c.cx, ty - c.cy);
    if (d <= bestDist) {
      bestDist = d;
      bestCorner = c.mode;
    }
  }
  if (bestCorner !== "none") return bestCorner;

  // 2. Check 4 edges
  const withinX = tx >= left - EDGE_HIT && tx <= right + EDGE_HIT;
  const withinY = ty >= top - EDGE_HIT && ty <= bottom + EDGE_HIT;
  if (withinX && Math.abs(ty - top) <= EDGE_HIT) return "top";
  if (withinX && Math.abs(ty - bottom) <= EDGE_HIT) return "bottom";
  if (withinY && Math.abs(tx - left) <= EDGE_HIT) return "left";
  if (withinY && Math.abs(tx - right) <= EDGE_HIT) return "right";

  // 3. Inside crop box => move
  if (tx >= left && tx <= right && ty >= top && ty <= bottom) {
    return "move";
  }

  return "none";
}

export default function ImageCropModal({
  visible,
  imageUri,
  fileName,
  saving = false,
  onCancel,
  onSave,
}: Props) {
  const { t } = useTranslation();
  const { top, modalPadding } = useScreenInsets();
  const { width: screenW, height: screenH } = useWindowDimensions();

  const [preparing, setPreparing] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [workingUri, setWorkingUri] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [aspect, setAspect] = useState<AspectKey>("free");
  const [cropRect, setCropRect] = useState<Rect>({ x: 0, y: 0, w: 200, h: 200 });

  const stageW = Math.max(200, screenW - 32 - STAGE_PAD * 2);
  const stageH = Math.max(220, screenH - top - modalPadding - 220 - STAGE_PAD * 2);

  const displayBox = useMemo(() => {
    if (!naturalSize || !naturalSize.width || !naturalSize.height) {
      return { width: stageW, height: stageH };
    }
    const scale = Math.min(stageW / naturalSize.width, stageH / naturalSize.height);
    const width = Math.max(80, Math.round(naturalSize.width * scale));
    const height = Math.max(80, Math.round(naturalSize.height * scale));
    return { width, height };
  }, [naturalSize, stageW, stageH]);

  const cropRectRef = useRef(cropRect);
  cropRectRef.current = cropRect;
  const displayBoxRef = useRef(displayBox);
  displayBoxRef.current = displayBox;
  const aspectRef = useRef(aspect);
  aspectRef.current = aspect;

  const resetCropToBox = useCallback(
    (box: { width: number; height: number }, nextAspect: AspectKey = "free") => {
      const ratio = aspectRatioValue(nextAspect);
      if (!ratio) {
        setCropRect({ x: 0, y: 0, w: box.width, h: box.height });
        return;
      }
      let w = box.width;
      let h = w / ratio;
      if (h > box.height) {
        h = box.height;
        w = h * ratio;
      }
      setCropRect({
        x: Math.round((box.width - w) / 2),
        y: Math.round((box.height - h) / 2),
        w: Math.round(w),
        h: Math.round(h),
      });
    },
    []
  );

  // Prepare image: download remote URL if needed + normalize EXIF/HEIC to JPEG
  useEffect(() => {
    let active = true;
    if (!visible || !imageUri) {
      setWorkingUri(null);
      setNaturalSize(null);
      setErrorText(null);
      setAspect("free");
      return;
    }

    const prepare = async () => {
      setPreparing(true);
      setErrorText(null);
      setAspect("free");
      try {
        let localUri = imageUri;
        if (/^https?:\/\//i.test(imageUri)) {
          const dest = new File(Paths.cache, `crop_src_${Date.now()}.img`);
          const downloaded = await File.downloadFileAsync(imageUri, dest, {
            idempotent: true,
          });
          localUri = downloaded.uri;
        }

        const manipulator = await getImageManipulator();
        if (manipulator) {
          // Normalizes EXIF rotation and converts iOS HEIC -> JPEG with exact natural dimensions
          const normalized = await manipulator.manipulateAsync(localUri, [], {
            compress: 0.95,
            format: manipulator.SaveFormat.JPEG,
          });
          if (!active) return;
          setWorkingUri(normalized.uri);
          setNaturalSize({ width: normalized.width, height: normalized.height });
          return;
        }

        const size = await getImageSize(localUri);
        if (!active) return;
        setWorkingUri(localUri);
        setNaturalSize(size);
      } catch (err) {
        if (!active) return;
        setErrorText(err instanceof Error ? err.message : t("Something went wrong"));
      } finally {
        if (active) setPreparing(false);
      }
    };

    void prepare();
    return () => {
      active = false;
    };
  }, [visible, imageUri, t]);

  // Initialize crop rect whenever displayBox updates
  useEffect(() => {
    if (!naturalSize) return;
    resetCropToBox(displayBox, aspect);
  }, [naturalSize, displayBox.width, displayBox.height, resetCropToBox]);

  const handleSelectAspect = (next: AspectKey) => {
    setAspect(next);
    resetCropToBox(displayBox, next);
  };

  const handleRotate = async () => {
    if (!workingUri || preparing || cropping || saving) return;
    try {
      setPreparing(true);
      const manipulator = await getImageManipulator();
      if (!manipulator) return;
      const rotated = await manipulator.manipulateAsync(workingUri, [{ rotate: 90 }], {
        compress: 0.95,
        format: manipulator.SaveFormat.JPEG,
      });
      setWorkingUri(rotated.uri);
      setNaturalSize({ width: rotated.width, height: rotated.height });
      setAspect("free");
    } catch {
      // ignore
    } finally {
      setPreparing(false);
    }
  };

  const startRectRef = useRef<Rect>({ x: 0, y: 0, w: 0, h: 0 });
  const dragModeRef = useRef<DragMode>("none");

  const stageResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          const rect = cropRectRef.current;
          startRectRef.current = { ...rect };
          const tx = evt.nativeEvent.locationX - STAGE_PAD;
          const ty = evt.nativeEvent.locationY - STAGE_PAD;
          dragModeRef.current = detectDragMode(tx, ty, rect);
        },
        onPanResponderMove: (_evt, gesture) => {
          const mode = dragModeRef.current;
          if (mode === "none") return;

          const s = startRectRef.current;
          const box = displayBoxRef.current;
          const { dx, dy } = gesture;

          if (mode === "move") {
            const x = clamp(s.x + dx, 0, Math.max(0, box.width - s.w));
            const y = clamp(s.y + dy, 0, Math.max(0, box.height - s.h));
            setCropRect({ x, y, w: s.w, h: s.h });
            return;
          }

          let left = s.x;
          let topY = s.y;
          let right = s.x + s.w;
          let bottom = s.y + s.h;

          if (mode === "tl" || mode === "bl" || mode === "left") {
            left = clamp(s.x + dx, 0, right - MIN_CROP);
          }
          if (mode === "tr" || mode === "br" || mode === "right") {
            right = clamp(s.x + s.w + dx, left + MIN_CROP, box.width);
          }
          if (mode === "tl" || mode === "tr" || mode === "top") {
            topY = clamp(s.y + dy, 0, bottom - MIN_CROP);
          }
          if (mode === "bl" || mode === "br" || mode === "bottom") {
            bottom = clamp(s.y + s.h + dy, topY + MIN_CROP, box.height);
          }

          const ratio = aspectRatioValue(aspectRef.current);
          let w = right - left;
          let h = bottom - topY;

          if (ratio) {
            if (mode === "top" || mode === "bottom") {
              w = clamp(h * ratio, MIN_CROP, box.width);
              const cx = s.x + s.w / 2;
              left = clamp(cx - w / 2, 0, box.width - w);
              right = left + w;
              h = w / ratio;
              if (mode === "top") topY = clamp(bottom - h, 0, bottom - MIN_CROP);
              else bottom = clamp(topY + h, topY + MIN_CROP, box.height);
            } else {
              h = w / ratio;
              if (mode === "tl" || mode === "tr") {
                topY = bottom - h;
                if (topY < 0) {
                  topY = 0;
                  h = bottom;
                  w = h * ratio;
                  if (mode === "tl") left = right - w;
                  else right = left + w;
                }
              } else {
                bottom = topY + h;
                if (bottom > box.height) {
                  bottom = box.height;
                  h = bottom - topY;
                  w = h * ratio;
                  if (mode === "bl" || mode === "left") left = right - w;
                  else right = left + w;
                }
              }
            }
          }

          const finalLeft = clamp(left, 0, Math.max(0, box.width - MIN_CROP));
          const finalTop = clamp(topY, 0, Math.max(0, box.height - MIN_CROP));
          const finalW = clamp(right - finalLeft, MIN_CROP, box.width - finalLeft);
          const finalH = clamp(bottom - finalTop, MIN_CROP, box.height - finalTop);

          setCropRect({
            x: finalLeft,
            y: finalTop,
            w: finalW,
            h: finalH,
          });
        },
        onPanResponderRelease: () => {
          dragModeRef.current = "none";
        },
        onPanResponderTerminate: () => {
          dragModeRef.current = "none";
        },
      }),
    []
  );

  const handleConfirm = async () => {
    if (!workingUri || !naturalSize || cropping || saving) return;
    setCropping(true);
    try {
      const scaleX = naturalSize.width / displayBox.width;
      const scaleY = naturalSize.height / displayBox.height;

      const originX = clamp(Math.round(cropRect.x * scaleX), 0, naturalSize.width - 1);
      const originY = clamp(Math.round(cropRect.y * scaleY), 0, naturalSize.height - 1);
      const width = clamp(
        Math.round(cropRect.w * scaleX),
        1,
        naturalSize.width - originX
      );
      const height = clamp(
        Math.round(cropRect.h * scaleY),
        1,
        naturalSize.height - originY
      );

      const manipulator = await getImageManipulator();
      if (!manipulator) {
        await onSave({
          uri: workingUri,
          name: ensureJpgName(fileName),
          type: "image/jpeg",
        });
        return;
      }

      const cropped = await manipulator.manipulateAsync(
        workingUri,
        [{ crop: { originX, originY, width, height } }],
        { compress: 0.85, format: manipulator.SaveFormat.JPEG }
      );

      await onSave({
        uri: cropped.uri,
        name: ensureJpgName(fileName),
        type: "image/jpeg",
      });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : t("Something went wrong"));
    } finally {
      setCropping(false);
    }
  };

  const busy = preparing || cropping || saving;

  return (
    <Modal
      visible={visible}
      transparent={false}
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onCancel}
    >
      <StatusBar backgroundColor="#0B0F19" barStyle="light-content" />
      <View style={styles.root}>
        <View style={[styles.header, { paddingTop: Math.max(top, 14) }]}>
          <Pressable style={styles.headerBtn} onPress={onCancel} disabled={busy}>
            <Text style={styles.cancelText}>{t("Cancel")}</Text>
          </Pressable>
          <Text style={styles.headerTitle}>{t("Crop photo")}</Text>
          <Pressable
            style={[styles.saveBtn, (busy || !workingUri) && styles.saveBtnDisabled]}
            onPress={() => void handleConfirm()}
            disabled={busy || !workingUri}
          >
            {cropping || saving ? (
              <ActivityIndicator size="small" color={AppColors.white} />
            ) : (
              <Text style={styles.saveText}>{t("Save")}</Text>
            )}
          </Pressable>
        </View>

        <View style={styles.stageWrap}>
          {preparing ? (
            <ActivityIndicator size="large" color={AppColors.white} />
          ) : errorText ? (
            <Text style={styles.errorText}>{errorText}</Text>
          ) : workingUri ? (
            <View
              style={{
                width: displayBox.width + STAGE_PAD * 2,
                height: displayBox.height + STAGE_PAD * 2,
                padding: STAGE_PAD,
                position: "relative",
              }}
            >
              {/* Visual image + overlays (all pointerEvents="none" so single responder gets exact coords) */}
              <View
                pointerEvents="none"
                style={{
                  width: displayBox.width,
                  height: displayBox.height,
                  position: "relative",
                }}
              >
                <Image
                  source={{ uri: workingUri }}
                  style={{ width: displayBox.width, height: displayBox.height }}
                  resizeMode="stretch"
                />

                {/* Dimmed masks around crop area */}
                <View
                  style={[
                    styles.mask,
                    { top: 0, left: 0, right: 0, height: cropRect.y },
                  ]}
                />
                <View
                  style={[
                    styles.mask,
                    {
                      top: cropRect.y + cropRect.h,
                      left: 0,
                      right: 0,
                      bottom: 0,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.mask,
                    {
                      top: cropRect.y,
                      left: 0,
                      width: cropRect.x,
                      height: cropRect.h,
                    },
                  ]}
                />
                <View
                  style={[
                    styles.mask,
                    {
                      top: cropRect.y,
                      left: cropRect.x + cropRect.w,
                      right: 0,
                      height: cropRect.h,
                    },
                  ]}
                />

                {/* Visual crop frame */}
                <View
                  style={[
                    styles.cropFrame,
                    {
                      left: cropRect.x,
                      top: cropRect.y,
                      width: cropRect.w,
                      height: cropRect.h,
                    },
                  ]}
                >
                  {/* Rule of thirds grid */}
                  <View style={[styles.gridLineH, { top: "33.3%" }]} />
                  <View style={[styles.gridLineH, { top: "66.6%" }]} />
                  <View style={[styles.gridLineV, { left: "33.3%" }]} />
                  <View style={[styles.gridLineV, { left: "66.6%" }]} />

                  {/* 4 bold corner brackets */}
                  <View style={[styles.cornerBar, styles.cornerTL]} />
                  <View style={[styles.cornerBar, styles.cornerTR]} />
                  <View style={[styles.cornerBar, styles.cornerBL]} />
                  <View style={[styles.cornerBar, styles.cornerBR]} />

                  {/* 4 edge grab pills */}
                  <View style={[styles.edgePillH, styles.edgeTop]} />
                  <View style={[styles.edgePillH, styles.edgeBottom]} />
                  <View style={[styles.edgePillV, styles.edgeLeft]} />
                  <View style={[styles.edgePillV, styles.edgeRight]} />
                </View>
              </View>

              {/* Single unified touch layer covering image + 24px margin on all sides */}
              <View
                {...stageResponder.panHandlers}
                style={styles.touchLayer}
                collapsable={false}
              />
            </View>
          ) : null}
        </View>

        <View style={[styles.toolbar, { paddingBottom: Math.max(modalPadding, 16) }]}>
          <View style={styles.aspectRow}>
            {(["free", "1:1", "4:3", "16:9"] as AspectKey[]).map((key) => (
              <Pressable
                key={key}
                style={[styles.aspectChip, aspect === key && styles.aspectChipActive]}
                onPress={() => handleSelectAspect(key)}
                disabled={busy}
              >
                <Text
                  style={[
                    styles.aspectChipText,
                    aspect === key && styles.aspectChipTextActive,
                  ]}
                >
                  {key === "free" ? t("Free") : key}
                </Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.toolActions}>
            <Pressable
              style={styles.toolBtn}
              onPress={() => void handleRotate()}
              disabled={busy}
            >
              <Ionicons name="refresh-outline" size={18} color={AppColors.white} />
              <Text style={styles.toolBtnText}>{t("Rotate")}</Text>
            </Pressable>
            <Pressable
              style={styles.toolBtn}
              onPress={() => {
                setAspect("free");
                resetCropToBox(displayBox, "free");
              }}
              disabled={busy}
            >
              <Ionicons name="scan-outline" size={18} color={AppColors.white} />
              <Text style={styles.toolBtnText}>{t("Reset")}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "#0B0F19",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  headerBtn: {
    paddingVertical: 6,
    paddingHorizontal: 4,
    minWidth: 64,
  },
  cancelText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 15,
    color: "rgba(255,255,255,0.82)",
  },
  headerTitle: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 16,
    color: AppColors.white,
  },
  saveBtn: {
    minWidth: 72,
    height: 36,
    borderRadius: 8,
    backgroundColor: AppColors.primary,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  saveBtnDisabled: {
    opacity: 0.55,
  },
  saveText: {
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 14,
    color: AppColors.white,
  },
  stageWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  touchLayer: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "transparent",
    zIndex: 30,
  },
  errorText: {
    fontFamily: FONTS.LexendRegular,
    fontSize: 14,
    color: "#FCA5A5",
    textAlign: "center",
    paddingHorizontal: 20,
  },
  mask: {
    position: "absolute",
    backgroundColor: "rgba(0,0,0,0.58)",
  },
  cropFrame: {
    position: "absolute",
    borderWidth: 1.5,
    borderColor: AppColors.white,
  },
  gridLineH: {
    position: "absolute",
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.45)",
  },
  gridLineV: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.45)",
  },
  cornerBar: {
    position: "absolute",
    width: 22,
    height: 22,
    borderColor: AppColors.white,
  },
  cornerTL: { top: -2, left: -2, borderTopWidth: 4, borderLeftWidth: 4 },
  cornerTR: { top: -2, right: -2, borderTopWidth: 4, borderRightWidth: 4 },
  cornerBL: { bottom: -2, left: -2, borderBottomWidth: 4, borderLeftWidth: 4 },
  cornerBR: { bottom: -2, right: -2, borderBottomWidth: 4, borderRightWidth: 4 },
  edgePillH: {
    position: "absolute",
    left: "50%",
    marginLeft: -16,
    width: 32,
    height: 4,
    borderRadius: 2,
    backgroundColor: AppColors.white,
  },
  edgeTop: { top: -2 },
  edgeBottom: { bottom: -2 },
  edgePillV: {
    position: "absolute",
    top: "50%",
    marginTop: -16,
    width: 4,
    height: 32,
    borderRadius: 2,
    backgroundColor: AppColors.white,
  },
  edgeLeft: { left: -2 },
  edgeRight: { right: -2 },
  toolbar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.1)",
  },
  aspectRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },
  aspectChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.1)",
  },
  aspectChipActive: {
    backgroundColor: AppColors.primary,
  },
  aspectChipText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 12.5,
    color: "rgba(255,255,255,0.8)",
  },
  aspectChipTextActive: {
    color: AppColors.white,
  },
  toolActions: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 14,
  },
  toolBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  toolBtnText: {
    fontFamily: FONTS.LexendMedium,
    fontSize: 13,
    color: AppColors.white,
  },
});
