import React from "react";
import { Pressable, StyleSheet, View } from "react-native";

export type TriState = "all" | "partial" | "none";

type Props = {
  state: TriState;
  disabled?: boolean;
  onPress: () => void;
};

const TRACK_COLORS: Record<TriState, string> = {
  all: "#22C55E", // Green: all selected
  partial: "#F59E0B", // Orange: some selected
  none: "#EF4444", // Red: none selected
};

const THUMB_LEFT: Record<TriState, number> = {
  none: 3,
  partial: 13,
  all: 23,
};

export default function TriStateSwitch({ state, disabled = false, onPress }: Props) {
  const safeState: TriState =
    state === "all" || state === "partial" || state === "none" ? state : "none";
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="switch"
      accessibilityState={{
        checked: safeState === "all",
        disabled,
      }}
      style={[
        styles.track,
        { backgroundColor: TRACK_COLORS[safeState] },
        disabled && styles.disabled,
      ]}
    >
      <View style={[styles.thumb, { left: THUMB_LEFT[safeState] }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    width: 46,
    height: 26,
    borderRadius: 13,
    justifyContent: "center",
    position: "relative",
    flexShrink: 0,
  },
  thumb: {
    position: "absolute",
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    shadowColor: "#000000",
    shadowOpacity: 0.2,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  disabled: {
    opacity: 0.55,
  },
});
