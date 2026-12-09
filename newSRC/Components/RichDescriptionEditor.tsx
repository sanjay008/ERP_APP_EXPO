import React, { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { StyleSheet, View } from "react-native";
import {
  RichEditor,
  RichToolbar,
  actions,
} from "react-native-pell-rich-editor";
import { Colors } from "../utils/colors";
import { FONTS } from "../utils/FONTS";

export type RichDescriptionEditorHandle = {
  blur: () => void;
  focus: () => void;
};

type Props = {
  value: string;
  onChange: (html: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  placeholder?: string;
  error?: boolean;
  disabled?: boolean;
  compact?: boolean;
  contentKey?: string | number;
};

const RichDescriptionEditor = forwardRef<RichDescriptionEditorHandle, Props>(
  function RichDescriptionEditor(
    {
      value,
      onChange,
      onFocus,
      onBlur,
      placeholder = "Type here...",
      error = false,
      disabled = false,
      compact = false,
      contentKey,
    },
    ref
  ) {
    const editorRef = useRef<RichEditor>(null);
    const initializedRef = useRef(false);
    const editorHeight = compact ? 120 : 140;

    useImperativeHandle(ref, () => ({
      blur: () => {
        try {
          editorRef.current?.blurContentEditor();
          editorRef.current?.dismissKeyboard?.();
        } catch {
          // ignore
        }
      },
      focus: () => {
        try {
          editorRef.current?.focusContentEditor();
        } catch {
          // ignore
        }
      },
    }));

    useEffect(() => {
      if (contentKey !== undefined) {
        initializedRef.current = false;
      }
    }, [contentKey]);

    useEffect(() => {
      if (initializedRef.current) {
        return;
      }
      editorRef.current?.setContentHTML(value || "");
      if (value || contentKey !== undefined) {
        initializedRef.current = true;
      }
    }, [value, contentKey]);

    return (
      <View style={styles.wrapper}>
        <View
          style={[
            styles.editorShell,
            { height: editorHeight },
            error ? styles.editorError : null,
            disabled ? styles.editorDisabled : null,
          ]}
        >
          <RichEditor
            ref={editorRef}
            scrollEnabled
            disabled={disabled}
            initialContentHTML={value || ""}
            placeholder={placeholder}
            onChange={onChange}
            onFocus={onFocus}
            onBlur={onBlur}
            useContainer={false}
            initialHeight={editorHeight}
            editorStyle={{
              backgroundColor: Colors.white,
              color: Colors.black,
              placeholderColor: Colors.placeholder,
              contentCSSText: `
              font-family: ${FONTS.OutfitRegular};
              font-size: 14px;
              line-height: 22px;
              min-height: ${editorHeight - 8}px;
              padding: 10px;
              margin: 0;
              word-break: break-word;
            `,
              cssText: `
              html, body {
                height: 100%;
                margin: 0;
                padding: 0;
                background-color: ${Colors.white};
              }
              #editor {
                min-height: ${editorHeight - 8}px;
              }
            `,
            }}
            style={[styles.editorInner, { height: editorHeight }]}
          />
        </View>

        <View style={[styles.toolbarShell, error ? styles.editorError : null]}>
          <RichToolbar
            editor={editorRef}
            disabled={disabled}
            selectedIconTint={Colors.primary}
            iconTint={Colors.black}
            actions={[
              actions.setBold,
              actions.setItalic,
              actions.setUnderline,
              actions.heading1,
              actions.heading2,
              actions.insertBulletsList,
              actions.insertOrderedList,
              actions.undo,
              actions.redo,
            ]}
            style={styles.toolbarInner}
          />
        </View>
      </View>
    );
  }
);

export default React.memo(RichDescriptionEditor);

const styles = StyleSheet.create({
  wrapper: {
    gap: 10,
    width: "100%",
  },
  editorShell: {
    width: "100%",
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    backgroundColor: Colors.white,
    overflow: "hidden",
  },
  editorInner: {
    width: "100%",
    backgroundColor: Colors.white,
  },
  editorError: {
    borderColor: Colors.dicline,
  },
  editorDisabled: {
    opacity: 0.55,
  },
  toolbarShell: {
    width: "100%",
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    backgroundColor: Colors.SquareBtnBG,
    overflow: "hidden",
  },
  toolbarInner: {
    backgroundColor: Colors.SquareBtnBG,
  },
});
