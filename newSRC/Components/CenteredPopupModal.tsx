import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Image,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type KeyboardEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Images } from "../utils/Images";
import { ignoreHardwareBack } from "../utils/modalBack";
import { FONTS } from "../utils/FONTS";
import { AppColors } from "../utils/theme";

const VERTICAL_MARGIN = 16;
const HORIZONTAL_MARGIN = 16;
const MIN_CARD_HEIGHT = 220;
const MAX_CARD_WIDTH = 480;
const FOCUS_SCROLL_PADDING = 20;

type PopupScrollContextValue = {
  /** Scrolls the popup body so the currently focused input stays visible above footer & keyboard. */
  scrollToFocusedInput: () => void;
};

const PopupScrollContext = createContext<PopupScrollContextValue>({
  scrollToFocusedInput: () => {},
});

export function useCenteredPopupScroll() {
  return useContext(PopupScrollContext);
}

/** Drop-in TextInput that auto-scrolls itself into view inside CenteredPopupModal on focus and multiline growth. */
export const PopupTextInput = React.forwardRef<
  TextInput,
  React.ComponentProps<typeof TextInput>
>(function PopupTextInput({ onFocus, onContentSizeChange, ...props }, ref) {
  const { scrollToFocusedInput } = useCenteredPopupScroll();
  return (
    <TextInput
      ref={ref}
      {...props}
      onFocus={(event) => {
        scrollToFocusedInput();
        onFocus?.(event);
      }}
      onContentSizeChange={(event) => {
        if (props.multiline) {
          scrollToFocusedInput();
        }
        onContentSizeChange?.(event);
      }}
    />
  );
});

type Props = {
  visible: boolean;
  title: string;
  onClose: () => void;
  onBack?: () => void;
  closeDisabled?: boolean;
  /** When true (default), Android hardware back does not dismiss the popup. */
  protected?: boolean;
  /** Optional content rendered directly under the fixed header (e.g. error banner). */
  headerExtra?: React.ReactNode;
  /** Fixed footer rendered below the scrollable body (e.g. primary Submit button). */
  footer?: React.ReactNode;
  /** Scrollable body content. */
  children: React.ReactNode;
  bodyContentStyle?: StyleProp<ViewStyle>;
  /** Secondary sheets / pickers rendered inside the same Modal tree. */
  overlays?: React.ReactNode;
};

export default function CenteredPopupModal({
  visible,
  title,
  onClose,
  onBack,
  closeDisabled = false,
  protected: isProtected = true,
  headerExtra,
  footer,
  children,
  bodyContentStyle,
  overlays,
}: Props) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();

  const [backdropHeight, setBackdropHeight] = useState(windowHeight);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const baseBackdropHeightRef = useRef(windowHeight);
  const keyboardDurationRef = useRef(240);

  const scrollViewRef = useRef<ScrollView>(null);
  const scrollOffsetRef = useRef(0);
  const scrollTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const translateY = useSharedValue(0);
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.96);

  const clearScrollTimers = useCallback(() => {
    scrollTimersRef.current.forEach(clearTimeout);
    scrollTimersRef.current = [];
  }, []);

  // Measure the focused TextInput relative to the body ScrollView and scroll it into view.
  const scrollToFocusedInput = useCallback(() => {
    const scrollNode = scrollViewRef.current;
    const focusedInput = (
      TextInput.State as unknown as {
        currentlyFocusedInput?: () => {
          measureInWindow?: (
            cb: (x: number, y: number, width: number, height: number) => void
          ) => void;
        } | null;
      }
    )?.currentlyFocusedInput?.();

    if (!scrollNode || !focusedInput?.measureInWindow) return;

    scrollNode.measureInWindow((_sx, scrollTop, _sw, scrollHeight) => {
      if (!scrollHeight) return;
      focusedInput.measureInWindow?.((_ix, inputTop, _iw, inputHeight) => {
        const visibleTop = scrollTop + 12;
        const visibleBottom = scrollTop + scrollHeight - FOCUS_SCROLL_PADDING;
        const inputBottom = inputTop + inputHeight;

        if (inputBottom > visibleBottom) {
          const delta = inputBottom - visibleBottom;
          scrollNode.scrollTo({
            y: Math.max(0, scrollOffsetRef.current + delta),
            animated: true,
          });
        } else if (inputTop < visibleTop) {
          const delta = visibleTop - inputTop;
          scrollNode.scrollTo({
            y: Math.max(0, scrollOffsetRef.current - delta),
            animated: true,
          });
        }
      });
    });
  }, []);

  const scheduleScrollToFocused = useCallback(() => {
    clearScrollTimers();
    // Run once after immediate layout and once after keyboard/maxHeight animation settles.
    scrollTimersRef.current.push(setTimeout(scrollToFocusedInput, 90));
    scrollTimersRef.current.push(setTimeout(scrollToFocusedInput, 260));
  }, [clearScrollTimers, scrollToFocusedInput]);

  useEffect(() => {
    if (!visible) {
      setKeyboardHeight(0);
      clearScrollTimers();
      opacity.value = 0;
      scale.value = 0.96;
      translateY.value = 0;
      return;
    }

    opacity.value = withTiming(1, {
      duration: 200,
      easing: Easing.out(Easing.cubic),
    });
    scale.value = withTiming(1, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
    });
  }, [visible, clearScrollTimers, opacity, scale, translateY]);

  useEffect(() => {
    if (!visible) return;

    const handleShow = (event: KeyboardEvent) => {
      const nextHeight = Math.max(0, event.endCoordinates?.height || 0);
      keyboardDurationRef.current =
        Platform.OS === "ios" ? event.duration || 250 : 220;
      setKeyboardHeight(nextHeight);
      if (nextHeight > 0) {
        scheduleScrollToFocused();
      }
    };

    const handleHide = (event: KeyboardEvent) => {
      keyboardDurationRef.current =
        Platform.OS === "ios" ? event.duration || 220 : 180;
      setKeyboardHeight(0);
    };

    const subs =
      Platform.OS === "ios"
        ? [
            Keyboard.addListener("keyboardWillShow", handleShow),
            Keyboard.addListener("keyboardWillChangeFrame", handleShow),
            Keyboard.addListener("keyboardWillHide", handleHide),
          ]
        : [
            Keyboard.addListener("keyboardDidShow", handleShow),
            Keyboard.addListener("keyboardDidHide", handleHide),
          ];

    return () => {
      subs.forEach((s) => s.remove());
      clearScrollTimers();
    };
  }, [visible, scheduleScrollToFocused, clearScrollTimers]);

  const onBackdropLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextH = event.nativeEvent.layout.height;
      if (nextH <= 0) return;
      setBackdropHeight(nextH);
      // Record un-shrunk modal height whenever the keyboard is closed.
      if (keyboardHeight === 0) {
        baseBackdropHeightRef.current = nextH;
      }
    },
    [keyboardHeight]
  );

  // Detect any OS-level modal window resize (e.g. Android adjustResize) to avoid double adjustment.
  const effectiveBackdropHeight = backdropHeight > 0 ? backdropHeight : windowHeight;
  const osShrink =
    keyboardHeight > 0
      ? Math.max(0, baseBackdropHeightRef.current - effectiveBackdropHeight)
      : 0;
  const effectiveKeyboardHeight =
    keyboardHeight > 0 ? Math.max(0, keyboardHeight - osShrink) : 0;

  // Compute safe vertical bounds [topBound, bottomBound] dynamically from real insets & keyboard.
  const topBound = insets.top + VERTICAL_MARGIN;
  const bottomBound =
    keyboardHeight > 0
      ? effectiveBackdropHeight - effectiveKeyboardHeight - VERTICAL_MARGIN
      : effectiveBackdropHeight - insets.bottom - VERTICAL_MARGIN;

  const availableHeight = Math.max(MIN_CARD_HEIGHT, bottomBound - topBound);
  const maxCardHeight =
    keyboardHeight > 0
      ? availableHeight
      : Math.min(effectiveBackdropHeight * 0.86, availableHeight);

  // Center the popup in [topBound, bottomBound]; mathematically clamped below insets.top + margin.
  const targetCenter = topBound + availableHeight / 2;
  const targetTranslateY = targetCenter - effectiveBackdropHeight / 2;

  useEffect(() => {
    if (!visible) return;
    translateY.value = withTiming(targetTranslateY, {
      duration: keyboardDurationRef.current,
      easing: Easing.out(Easing.cubic),
    });
  }, [visible, targetTranslateY, translateY]);

  const backdropAnimStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  const onBodyScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollOffsetRef.current = e.nativeEvent.contentOffset.y;
  }, []);

  const contextValue = useMemo<PopupScrollContextValue>(
    () => ({ scrollToFocusedInput: scheduleScrollToFocused }),
    [scheduleScrollToFocused]
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={isProtected ? ignoreHardwareBack : onClose}
    >
      <View style={styles.root} onLayout={onBackdropLayout}>
        {/* Dimmed backdrop — tap outside dismisses keyboard without closing popup */}
        <Animated.View style={[styles.backdrop, backdropAnimStyle]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={Keyboard.dismiss}
            accessible={false}
          />
        </Animated.View>

        {/* Centered floating card */}
        <Animated.View
          style={[
            styles.card,
            { maxHeight: maxCardHeight },
            cardAnimStyle,
          ]}
        >
          {/* Fixed Header */}
          <Pressable
            style={styles.header}
            onPress={Keyboard.dismiss}
            accessible={false}
          >
            {onBack ? (
              <Pressable
                style={styles.headerBtn}
                onPress={() => {
                  Keyboard.dismiss();
                  onBack();
                }}
                hitSlop={8}
              >
                <Image source={Images.BackIcon} style={styles.headerIcon} />
              </Pressable>
            ) : (
              <View style={styles.headerSpacer} />
            )}

            <Text style={styles.headerTitle} numberOfLines={1}>
              {title}
            </Text>

            <Pressable
              style={styles.headerBtn}
              onPress={() => {
                Keyboard.dismiss();
                onClose();
              }}
              disabled={closeDisabled}
              hitSlop={8}
            >
              <Image source={Images.CloseIcon} style={styles.headerIcon} />
            </Pressable>
          </Pressable>

          {headerExtra ? <View style={styles.headerExtra}>{headerExtra}</View> : null}

          {/* Scrollable Form Body */}
          <PopupScrollContext.Provider value={contextValue}>
            <ScrollView
              ref={scrollViewRef}
              style={styles.body}
              contentContainerStyle={[styles.bodyContent, bodyContentStyle]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
              bounces={false}
              onScroll={onBodyScroll}
              scrollEventThrottle={16}
            >
              <Pressable onPress={Keyboard.dismiss} accessible={false}>
                {children}
              </Pressable>
            </ScrollView>
          </PopupScrollContext.Provider>

          {/* Fixed Footer */}
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </Animated.View>
      </View>

      {overlays}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: HORIZONTAL_MARGIN,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15, 23, 42, 0.52)",
  },
  card: {
    width: "100%",
    maxWidth: MAX_CARD_WIDTH,
    backgroundColor: AppColors.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(15, 23, 42, 0.06)",
    overflow: "hidden",
    shadowColor: "#0F172A",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 14,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF1F5",
    backgroundColor: AppColors.white,
  },
  headerBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#F4F6F9",
    alignItems: "center",
    justifyContent: "center",
  },
  headerSpacer: {
    width: 34,
    height: 34,
  },
  headerIcon: {
    width: 15,
    height: 15,
    resizeMode: "contain",
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    marginHorizontal: 8,
    fontFamily: FONTS.LexendSemiBold,
    fontSize: 17,
    color: AppColors.black,
  },
  headerExtra: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  body: {
    flexShrink: 1,
  },
  bodyContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 18,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: "#EEF1F5",
    backgroundColor: AppColors.white,
  },
});
