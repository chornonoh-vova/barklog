import { HStack, Picker, Spacer, Text } from "@expo/ui/swift-ui";
import { accessibilityLabel, labelsHidden, pickerStyle, tag } from "@expo/ui/swift-ui/modifiers";
import { useCalendars } from "expo-localization";
import { useTranslation } from "react-i18next";
import { Linking } from "react-native";

import { PRIMARY, ROW_SPACING, SECONDARY, useRowShape } from "@/components/grouped/row-styles";
import { ActionRow } from "@/components/grouped/rows";
import { useNotificationsDenied } from "@/features/notifications/use-notifications-denied";
import { ALERT_TIMES, alertWindowText, formatTimeOfDay } from "@/features/profile/alert-time";
import { ProfileSection } from "@/features/profile/profile-section";
import { SettingsIcon } from "@/features/profile/settings-icon";
import { useReleaseAlertTime } from "@/lib/api/hooks";

export function ReleaseAlertsSection() {
  const { t } = useTranslation();
  const { minutes, save } = useReleaseAlertTime();
  const denied = useNotificationsDenied();
  const is24Hour = useCalendars()[0].uses24hourClock ?? true;
  const rowShape = useRowShape();

  if (minutes === undefined) return null;

  const off = t("releaseAlerts.notificationsOff");
  const openSettings = t("releaseAlerts.openSettings");

  return (
    <ProfileSection title={t("releaseAlerts.title")} footer={alertWindowText(minutes, is24Hour)}>
      <HStack spacing={ROW_SPACING} modifiers={rowShape}>
        <SettingsIcon systemName="bell.fill" color="systemRed" />
        <Text modifiers={[PRIMARY]}>{t("releaseAlerts.time")}</Text>
        <Spacer />
        <Picker
          selection={minutes}
          onSelectionChange={save}
          modifiers={[
            pickerStyle("menu"),
            labelsHidden(),
            accessibilityLabel(t("releaseAlerts.time")),
          ]}
        >
          {ALERT_TIMES.map((time) => (
            <Text key={time} modifiers={[tag(time)]}>
              {formatTimeOfDay(time, is24Hour)}
            </Text>
          ))}
        </Picker>
      </HStack>
      {denied ? (
        <ActionRow
          title={off}
          label={`${off}, ${openSettings}`}
          onPress={() => void Linking.openSettings()}
          icon={<SettingsIcon systemName="bell.slash.fill" color="systemGray" />}
          trailing={<Text modifiers={[SECONDARY]}>{openSettings}</Text>}
        />
      ) : null}
    </ProfileSection>
  );
}
