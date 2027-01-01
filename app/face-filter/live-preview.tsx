import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { BeautyCameraScreen } from "@/src/features/beauty-camera/BeautyCameraScreen";

export default function NaturalBeautyLivePreviewScreen() {
  const router = useRouter();

  return (
    <View style={styles.root}>
      <BeautyCameraScreen />
      <SafeAreaView pointerEvents="box-none" style={StyleSheet.absoluteFill}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Close Natural Beauty preview"
          style={styles.closeButton}
        >
          <Ionicons name="close" size={24} color="#FFFFFF" />
        </Pressable>
        <Text style={styles.title}>Natural Beauty · Preview</Text>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000000" },
  closeButton: {
    position: "absolute",
    top: 8,
    left: 16,
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.5)",
  },
  title: {
    position: "absolute",
    top: 20,
    left: 68,
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "600",
  },
});
