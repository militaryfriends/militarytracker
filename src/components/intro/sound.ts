/**
 * 첫 실행 인트로 소리 3개(앞부분 · 착지 · 고를 때) — 무음 스위치를 따르고, 듣던 음악을 끊지 않는다. 앞부분(beats)만 기본판 · 새해판이 다른 파일.
 *  · 영상(expo-video)에 소리를 섞지 않는 이유: iOS 에서 expo-video 는 무음 스위치를 무시하는 방식(.playback)으로 소리를 낸다.
 *  · 음소거한 영상이라도 재생 · 정지 때마다 expo-video 가 그 방식으로 되돌려 놓는다 → 소리 내기 직전마다 quiet() 로 다시 맞춘다.
 *  · expo-audio 네이티브 모듈이 없는 빌드(1.1.2 이하에 코드 푸시로 들어간 경우)에서는 소리 없이 그대로 돈다.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import type { IntroVersion, SoundName } from './timeline';

const STEP = require('../../../assets/intro/step.m4a');
const PICK = require('../../../assets/intro/pick.m4a');
const FILES: Record<IntroVersion, Record<SoundName, number>> = {
  base: { beats: require('../../../assets/intro/beats_base.m4a'), step: STEP, pick: PICK },
  ny: { beats: require('../../../assets/intro/beats_ny.m4a'), step: STEP, pick: PICK },
};

/** play(n, skip): skip 초만큼 건너뛰어 낸다 — 영상이 먼저 가 있을 때 소리를 그림에 맞춘다 */
export interface IntroSound { quiet: () => Promise<void>; play: (n: SoundName, skip?: number) => void; stop: () => void; release: () => void }
const SILENT: IntroSound = { quiet: async () => {}, play: () => {}, stop: () => {}, release: () => {} };

export function openIntroSound(ver: IntroVersion): IntroSound {
  if (Platform.OS === 'web' || !requireOptionalNativeModule('ExpoAudio')) return SILENT;
  try {
    // 모듈이 있는 빌드에서만 부른다 — 위에서 import 하면 없는 빌드가 켜지자마자 죽는다
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createAudioPlayer, setAudioModeAsync } = require('expo-audio') as typeof import('expo-audio');
    const files = FILES[ver];
    const p = Object.fromEntries((Object.keys(files) as SoundName[]).map((n) => [n, createAudioPlayer(files[n])])) as Record<SoundName, ReturnType<typeof createAudioPlayer>>;
    const each = (fn: (n: SoundName) => void) => (Object.keys(p) as SoundName[]).forEach((n) => { try { fn(n); } catch { /* 소리는 없어도 된다 */ } });
    let turn = 0; // 멈춘 뒤에 늦게 도착한 소리를 버린다
    const quiet = () => setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false }).catch(() => {});
    quiet();
    return {
      quiet,
      // 무음 스위치 설정이 먼저 끝난 뒤에 소리 — 순서가 뒤집히면 무음인 폰에서 소리가 난다
      play: (n, skip = 0) => {
        const my = turn;
        quiet().then(() => {
          if (my !== turn) return;
          if (skip > 0.02) { try { void Promise.resolve(p[n].seekTo(skip)).catch(() => {}); } catch { /* 못 건너뛰면 처음부터 */ } }
          p[n].play();
        }).catch(() => {});
      },
      stop: () => { turn += 1; each((n) => p[n].pause()); },
      release: () => { turn += 1; each((n) => p[n].remove()); },
    };
  } catch {
    return SILENT;
  }
}
