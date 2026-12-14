/** 의견 · 오류 보내기에 함께 붙이는 앱 정보 — 웹 */
import { Platform } from 'react-native';
import Constants from 'expo-constants';

export interface AppInfo {
  platform: string;
  os: string;
  version: string;
  runtime: string;
  update: string;
  nativeRev: number;
  device: string;
}

export function appInfo(): AppInfo {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  return {
    platform: Platform.OS,
    os: ua.slice(0, 160),
    version: String(Constants.expoConfig?.version ?? ''),
    runtime: 'web',
    update: '',
    nativeRev: 0,
    device: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '',
  };
}
