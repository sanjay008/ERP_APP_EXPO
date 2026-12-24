import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { AppColors } from "../utils/theme";
import { FONTS } from "../utils/FONTS";

type Props = {
  title: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  expanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
};

const TIMING_CONFIG = {
  duration: 240,
  easing: Easing.out(Easing.cubic),
};

export default function CollapsibleSection({
  title,
  icon,
  expanded,
  onToggle,
  children,
}: Props) {
  const [hasOpened, setHasOpened] = useState(expanded);
  const [contentHeight, setContentHeight] = useState(0);

  const progress = useSharedValue(expanded ? 1 : 0);
  const animatedHeight = useSharedValue(0);

  useEffect(() => {
    if (expanded && !hasOpened) {
      setHasOpened(true);
    }
    progress.value = withTiming(expanded ? 1 : 0, TIMING_CONFIG);
  }, [expanded, hasOpened, progress]);

  useEffect(() => {
    if (expanded) {
      if (contentHeight > 0) {
        animatedHeight.value = withTiming(contentHeight, TIMING_CONFIG);
      }
    } else {
      animatedHeight.value = withTiming(0, TIMING_CONFIG);
    }
  }, [expanded, contentHeight, animatedHeight]);

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${progress.value * 180}deg` }],
  }));

  const bodyContainerStyle = useAnimatedStyle(() => ({
    height: contentHeight > 0 ? animatedHeight.value : expanded ? undefined : 0,
    opacity: progress.value,
  }));

  return (
    <View style={styles.wrap}>
      <Pressable
        style={({ pressed }) => [styles.headerBtn, pressed && styles.headerBtnPressed]}
        onPress={onToggle}
      >
        <View style={styles.headerLeft}>
          <Ionicons name={icon} size={20} color={AppColors.white} />
          <Text style={styles.headerText}>{title}</Text>
        </View>
        <Animated.View style={chevronStyle}>
          <Ionicons name="chevron-down" size={18} color={AppColors.white} />
        </Animated.View>
      </Pressable>

      {hasOpened ? (
        <Animated.View style={[styles.clip, bodyContainerStyle]}>
          <View
            style={styles.measureInner}
            onLayout={(e) => {
              const nextH = Math.ceil(e.nativeEvent.layout.height);
              if (nextH > 0 && Math.abs(nextH - contentHeight) > 1) {
                setContentHeight(nextH);
              }
            }}
          >
            {children}
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    width: "100%",
  },
  headerBtn: {
    minHeight: 52,
    borderRadius: 8,
    backgroundColor: "#7E3AF2",
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerBtnPressed: {
    opacity: 0.88,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  headerText: {
    color: AppColors.white,
    fontSize: 15,
    fontFamily: FONTS.LexendSemiBold,
  },
  clip: {
    overflow: "hidden",
  },
  measureInner: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 8,
    paddingBottom: 4,
  },
});
