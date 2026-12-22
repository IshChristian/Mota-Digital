import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";
import { useT } from "@/context/I18nContext";
import { rideStyles } from "./rideStyles";
import { FindDriverHelp } from "./FindDriverHelp";

export type RetryReason = "expired" | "driver_cancelled";

type Props = {
  reason: RetryReason;
  destinationName: string;
  fare: number;
  /** The highest price allowed for this trip, when known. */
  maxFare?: number;
  busy: boolean;
  error?: string;
  onRetry: (fare: number) => void;
  onChange: () => void;
  onClose: () => void;
};

/** In place of a pop-up: no driver accepted, or the driver cancelled. One tap to try again. */
export function RetryPanel({ reason, destinationName, fare, maxFare, busy, error, onRetry, onChange, onClose }: Props) {
  const { colors } = useTheme();
  const t = useT();
  const s = rideStyles(colors);
  const raised = maxFare ? Math.min(maxFare, fare + 200) : fare + 200;
  const canRaise = raised > fare;
  return (
    <View style={s.panel}>
      <View style={s.row}>
        <View style={[s.iconBubble, { backgroundColor: `${colors.primary}1A` }]}>
          <Feather name={reason === "expired" ? "clock" : "user-x"} size={18} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={s.title}>{t(reason === "expired" ? "ux.no_driver_title" : "ux.driver_cancelled_title")}</Text>
          <Text style={s.subtitle} numberOfLines={1}>{destinationName}</Text>
        </View>
      </View>
      <Text style={s.body}>{t(reason === "expired" ? "ux.no_driver_body" : "ux.driver_cancelled_body")}</Text>
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      {canRaise && reason === "expired" ? (
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => onRetry(raised)} style={[s.primaryBtn, busy && { opacity: 0.6 }]}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>{t("ux.try_again_price", { fare: raised.toLocaleString() })}</Text>}
        </TouchableOpacity>
      ) : null}
      <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => onRetry(fare)} style={[reason === "expired" && canRaise ? s.secondaryBtn : s.primaryBtn, busy && { opacity: 0.6 }]}>
        {busy && !(reason === "expired" && canRaise) ? <ActivityIndicator color="#fff" /> : (
          <Text style={reason === "expired" && canRaise ? s.secondaryText : s.primaryText}>{t("ux.try_again_same", { fare: fare.toLocaleString() })}</Text>
        )}
      </TouchableOpacity>
      <FindDriverHelp />
      <View style={s.row}>
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={onChange} style={[s.secondaryBtn, { flex: 1 }]}><Text style={s.secondaryText}>{t("ux.change_trip")}</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={onClose} style={[s.secondaryBtn, { flex: 1 }]}><Text style={s.secondaryText}>{t("ux.close")}</Text></TouchableOpacity>
      </View>
    </View>
  );
}
