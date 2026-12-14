/**
 * 생체 인증의 두 가지 자동 동작(앱 전용, 1.1.1 빌드부터 — src/services/biometric.ts).
 *  · 앱 잠금: 설정에서 켠 사람만. 앱을 켰을 때(자동 로그인)와 5분 넘게 나갔다 돌아왔을 때 화면을 가리고 묻는다.
 *    방금 직접 로그인했거나 운동 중(/routine)이면 묻지 않는다. 기기에서 생체 인증이 사라졌으면 잠금을 끈다(갇히지 않게).
 *  · 일주일 만에 온 계정(12/14): 지문 · Face ID 로그인을 켠 사람만, 앱 잠금이 꺼져 있어도 열 때 한 번 묻는다. 로그아웃은 시키지 않는다.
 *  · 생체 로그인 안내: 비밀번호로 로그인한 직후 한 번 — [켜기] [나중에](90일 뒤 한 번 더) [다시 보지 않기].
 * 가림막은 로그인 화면처럼 항상 다크(D 팔레트).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { usePathname } from 'expo-router';
import { Text } from './Text';
import { D } from './auth/palette';
import { PressableScale } from '../ui';
import { useAuthStore } from '../stores/authStore';
import { showAlert } from '../utils/alert';
import {
  LOCK_AFTER_MS, appLockOn, bioAway, bioConfirm, bioName, bioSupport, enableBioLogin, markSeen, offerLater, offerNever, resetBioSupport,
  setAppLock, shouldOfferBio, takeManualLogin, takePasswordLogin, BioError,
} from '../services/biometric';
import { t as tx } from '../i18n';
import { euRoOf, eulReulOf } from '../utils/josa';

export function BioGate() {
  const uid = useAuthStore((s) => s.user?.uid);
  const onboarded = useAuthStore((s) => !!s.user?.onboardingDone);
  const pathname = usePathname();
  const path = useRef(pathname);
  path.current = pathname;
  const [locked, setLocked] = useState(false);
  const [away, setAway] = useState(false);
  const [name, setName] = useState('생체 인증');
  const asking = useRef(false);
  const leftAt = useRef<number | null>(null);
  const started = useRef(false);
  // 잠긴 동안에는 '쓴 시각'을 남기지 않는다 — 껐다 켜서 지나가지 못하게
  const lockedRef = useRef(false);
  lockedRef.current = locked;

  const unlock = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      resetBioSupport();
      const sup = await bioSupport();
      if (!sup.ok) {
        // 얼굴 · 지문이 기기에서 지워졌다 — 잠금을 풀고 끈다
        await setAppLock(false);
        setLocked(false);
        markSeen();
        return;
      }
      setName(bioName(sup.kind));
      if (await bioConfirm('밀리터리트래커 잠금 해제')) { setLocked(false); markSeen(); }
    } finally {
      asking.current = false;
    }
  }, []);

  /** 앱 잠금을 켰거나 일주일 만에 왔으면 잠그고 묻는다. 아니면 쓴 시각만 남긴다 */
  const check = useCallback(async (id: string) => {
    const [on, long] = await Promise.all([appLockOn().catch(() => false), bioAway(id).catch(() => false)]);
    if (useAuthStore.getState().user?.uid !== id) return;
    if (!on && !long) { markSeen(); return; }
    setAway(long);
    setLocked(true);
    lockedRef.current = true;
    unlock();
  }, [unlock]);

  // 앱을 켰을 때 — 자동 로그인으로 들어온 경우만
  useEffect(() => {
    if (!uid) { setLocked(false); started.current = false; return; }
    if (started.current) return;
    started.current = true;
    if (takeManualLogin()) { markSeen(); return; }
    check(uid);
  }, [uid, check]);

  // 나갔다 돌아왔을 때
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      const id = useAuthStore.getState().user?.uid;
      if (st === 'background') { leftAt.current = Date.now(); if (id && !lockedRef.current) markSeen(); return; }
      if (st !== 'active') return;
      const gone = leftAt.current ? Date.now() - leftAt.current : 0;
      leftAt.current = null;
      if (!id || gone < LOCK_AFTER_MS || path.current.startsWith('/routine')) return;
      check(id);
    });
    return () => sub.remove();
  }, [check]);

  // 비밀번호 로그인 직후 안내 — 온보딩이 끝난 계정만(첫 화면을 가로막지 않게 조금 뒤에)
  useEffect(() => {
    if (!uid || !onboarded || !takePasswordLogin()) return;
    const t = setTimeout(async () => {
      if (!(await shouldOfferBio(uid))) return;
      const sup = await bioSupport();
      const n = bioName(sup.kind);
      showAlert(tx('{n}{v} 로그인', { n, v: euRoOf(n) }), tx('다음부터 비밀번호 없이 {n}{v} 로그인할 수 있어요. 일주일 넘게 안 들어왔을 때도 한 번 확인합니다. 얼굴 · 지문 정보는 기기에만 있고 앱이나 서버로 오지 않습니다.', { n, v: euRoOf(n) }), [
        { text: '다시 보지 않기', onPress: () => { offerNever(); } },
        { text: '나중에', style: 'cancel', onPress: () => { offerLater(); } },
        {
          text: '켜기',
          onPress: async () => {
            try {
              await enableBioLogin();
              showAlert('켰어요', tx('다음 로그인부터 {n}{v} 쓸 수 있어요. 설정에서 언제든 끌 수 있습니다.', { n, v: eulReulOf(n) }));
            } catch (e) {
              if (e instanceof BioError && e.code === 'cancel') { offerLater(); return; }
              showAlert('켜지 못했어요', e instanceof BioError ? e.message : '잠시 후 설정에서 다시 해 주세요.');
            }
          },
        },
      ]);
    }, 1600);
    return () => clearTimeout(t);
  }, [uid, onboarded]);

  if (!locked || !uid) return null;
  return (
    <View style={styles.cover} accessibilityViewIsModal accessibilityLabel={tx('앱 잠금')}>
      <Text style={styles.title}>{away ? '오랜만이에요' : '잠겨 있어요'}</Text>
      <Text style={styles.sub}>{tx('{name}{v} 열어 주세요.', { name, v: euRoOf(name) })}</Text>
      <PressableScale style={styles.btn} onPress={unlock} accessibilityRole="button" accessibilityLabel={tx('잠금 해제')}>
        <Text style={styles.btnTxt}>잠금 해제</Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFillObject, backgroundColor: D.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, zIndex: 999 },
  title: { color: D.ink, fontSize: 22, fontWeight: '800' },
  sub: { color: D.muted, fontSize: 14, marginTop: 8 },
  btn: { marginTop: 28, height: 54, paddingHorizontal: 36, borderRadius: 27, backgroundColor: D.ink, alignItems: 'center', justifyContent: 'center' },
  btnTxt: { color: D.bg, fontSize: 16, fontWeight: '700' },
});
