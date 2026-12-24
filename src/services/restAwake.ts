/**
 * 쉬는 동안 화면 켜 두기 — 설정값(AsyncStorage)과 실제로 켜고 끄는 일. 규칙 · 계산은 src/utils/restAwake.ts.
 * expo-keep-awake 는 expo 가 늘 같이 넣는 모듈이다. 그래도 네이티브 모듈이 있는 빌드에서만, 처음 쓸 때 불러온다 —
 * 없는 빌드에서 require 하면 Metro 가 그 예외를 치명 오류로 넘겨 try/catch 로는 못 막는다(인트로 소리와 같은 방식,
 * components/intro/sound.ts). 웹은 아무 일도 하지 않는다.
 */
import { useLayoutEffect, useState } from 'react';
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { REST_AWAKE_DEFAULT_ON, REST_AWAKE_KEY, restAwakeFromSaved } from '../utils/restAwake';

type K = typeof import('expo-keep-awake');
let mod: K | null | undefined;
function keepAwake(): K | null {
  if (mod !== undefined) return mod;
  if (Platform.OS === 'web' || !requireOptionalNativeModule('ExpoKeepAwake')) return (mod = null);
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require('expo-keep-awake') as K;
  } catch {
    mod = null;
  }
  return mod;
}

const TAG = 'mt-workout-rest';
let awake = false;

/** 화면 켜 두기 켬/끔 — 같은 상태로 다시 부르면 아무 일도 하지 않는다 */
export function screenAwake(on: boolean): void {
  if (on === awake) return;
  const k = keepAwake();
  if (!k) return;
  awake = on;
  try {
    const p = on ? k.activateKeepAwakeAsync(TAG) : k.deactivateKeepAwake(TAG);
    // 켜기가 거절되면 폰의 화면 꺼짐 시간대로 둔다 — 다음 휴식에 다시 시도하게 표시를 되돌린다
    void Promise.resolve(p).catch(() => { if (on) awake = false; });
  } catch {
    if (on) awake = false;
  }
}

let enabled = REST_AWAKE_DEFAULT_ON;
const listeners = new Set<(on: boolean) => void>();

export function setRestAwake(on: boolean, remember = true): void {
  if (on !== enabled) {
    enabled = on;
    [...listeners].forEach((l) => l(on));
  }
  if (!on) screenAwake(false);
  if (remember) AsyncStorage.setItem(REST_AWAKE_KEY, on ? 'on' : 'off').catch(() => {});
}

export async function restoreRestAwake(): Promise<void> {
  try {
    setRestAwake(restAwakeFromSaved(await AsyncStorage.getItem(REST_AWAKE_KEY)), false);
  } catch {
    /* 기본값 */
  }
}

export function useRestAwake(): boolean {
  const [on, setOn] = useState(enabled);
  useLayoutEffect(() => {
    const l = (v: boolean) => setOn(v);
    listeners.add(l);
    setOn(enabled);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return on;
}
