import { Stack } from 'expo-router';
import { colors, useThemeMode } from '../../src/theme';

export default function BrowseLayout() {
  useThemeMode();
  return (
    <Stack
      screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
    />
  );
}
