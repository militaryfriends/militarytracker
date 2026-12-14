/** 의견 · 오류 보내기에 함께 붙이는 앱 정보 — 앱(어느 빌드 · 어느 코드 푸시인지 알아야 오류를 다시 낸다) */
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { nativeRev } from '../utils/nativeBuild';
import type { AppInfo } from './appInfo';

export type { AppInfo } from './appInfo';

export function appInfo(): AppInfo {
  const pc = (Platform.constants ?? {}) as Record<string, unknown>;
  const model = [pc.Brand, pc.Model ?? pc.interfaceIdiom].filter(Boolean).join(' ');
  return {
    platform: Platform.OS,
    os: String(Platform.Version ?? ''),
    version: String(Constants.expoConfig?.version ?? ''),
    runtime: String(Updates.runtimeVersion ?? ''),
    update: Updates.updateId ? `${Updates.updateId.slice(0, 8)}${Updates.isEmbeddedLaunch ? ' (빌드 기본)' : ''}` : '빌드 기본', // i18n-skip
    nativeRev: nativeRev(),
    device: model.slice(0, 80),
  };
}
