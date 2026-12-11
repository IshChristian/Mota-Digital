import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { Alert } from "@/components/GlobalAlert";
import { useT } from "@/context/I18nContext";
import { releaseApi } from "@/services/api";
import { isNewer, storeLinkFor, type Release } from "./releaseVersion";

const LATER_KEY = "releaseNotice:later";
const ASK_AGAIN_MS = 24 * 60 * 60 * 1000; // "Later" hides the reminder for a day

/**
 * Admin → Settings → App version decides what happens here:
 * - older than "Latest version": a reminder to update, with a button to the Play Store / App Store;
 * - older than "Minimum version": a full screen that can't be closed until the app is updated.
 */
export function ReleaseNotice() {
  const t = useT();
  const [forced, setForced] = useState<{ release: Release; url: string | null } | null>(null);
  const installed = Constants.expoConfig?.version || "0.0.0";

  const check = useCallback(async () => {
    try {
      const { data } = await releaseApi.getLatest();
      const url = storeLinkFor(data, Platform.OS);
      if (data.minVersion && isNewer(data.minVersion, installed)) { setForced({ release: data, url }); return; }
      setForced(null);
      if (!data.version || !isNewer(data.version, installed) || !url) return;
      const later = JSON.parse((await AsyncStorage.getItem(LATER_KEY)) || "null");
      if (later?.version === data.version && Date.now() - later.at < ASK_AGAIN_MS) return;
      Alert.alert(
        t("release.title"),
        [data.message, t("release.body", { version: data.version })].filter(Boolean).join("\n\n"),
        [
          { text: t("release.later"), style: "cancel", onPress: () => void AsyncStorage.setItem(LATER_KEY, JSON.stringify({ version: data.version, at: Date.now() })) },
          { text: t("release.update"), onPress: () => void Linking.openURL(url) },
        ],
      );
    } catch { /* The release check never blocks the app when the server can't be reached. */ }
  }, [installed, t]);

  useEffect(() => {
    void check();
    // Coming back from the store (or any time the app returns) checks again, so the forced screen clears after updating.
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") void check(); });
    return () => sub.remove();
  }, [check]);

  if (!forced) return null;
  return (
    <Modal visible animationType="fade" onRequestClose={() => {}} statusBarTranslucent>
      <View style={s.screen}>
        <View style={s.icon}><Feather name="download-cloud" size={38} color="#081019" /></View>
        <Text style={s.title}>{t("release.forced_title")}</Text>
        <Text style={s.body}>{forced.release.message || t("release.forced_body")}</Text>
        <Text style={s.version}>{t("release.versions", { installed, latest: forced.release.version || forced.release.minVersion || "" })}</Text>
        {forced.url ? (
          <TouchableOpacity accessibilityRole="button" style={s.button} onPress={() => void Linking.openURL(forced.url!)}>
            <Text style={s.buttonText}>{t(Platform.OS === "ios" ? "release.open_app_store" : "release.open_play_store")}</Text>
          </TouchableOpacity>
        ) : <Text style={s.body}>{t("release.no_link")}</Text>}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#081019", alignItems: "center", justifyContent: "center", padding: 28 },
  icon: { width: 84, height: 84, borderRadius: 26, backgroundColor: "#c8f04b", alignItems: "center", justifyContent: "center", marginBottom: 26 },
  title: { color: "#fff", fontSize: 26, fontWeight: "800", textAlign: "center" },
  body: { color: "#cbd5e1", fontSize: 16, lineHeight: 24, textAlign: "center", marginTop: 12 },
  version: { color: "#64748b", fontSize: 13, marginTop: 14 },
  button: { marginTop: 30, backgroundColor: "#c8f04b", borderRadius: 16, paddingVertical: 16, paddingHorizontal: 28, alignSelf: "stretch", alignItems: "center" },
  buttonText: { color: "#081019", fontSize: 17, fontWeight: "800" },
});
