/**
 * 생체 인증의 두 가지 자동 동작(앱 전용, 1.1.1 빌드부터 — src/services/biometric.ts).
 *  · 앱 잠금: 설정에서 켠 사람만. 앱을 켰을 때(자동 로그인)와 5분 넘게 나갔다 돌아왔을 때 화면을 가리고 묻는다.
 *    방금 직접 로그인했거나 운동 중이면 묻지 않는다 — 운동 중 = /routine 화면(유산소 타이머 등), 또는 최근에 세트를 건드렸거나
 *    휴식 타이머가 도는 운동 세션 · 방금 끝낸 결과 화면(utils/appLockExempt.ts). 기기에서 생체 인증이 사라졌으면 잠금을 끈다(갇히지 않게).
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
import { useAppStore } from '../stores/appStore';
import { showAlert } from '../utils/alert';
import {
  LOCK_AFTER_MS, appLockOn, bioConfirm, bioName, bioSupport, enableBioLogin, offerLater, offerNever, resetBioSupport,
  setAppLock, shouldOfferBio, takeManualLogin, takePasswordLogin, BioError,
} from '../services/biometric';
import { t as tx } from '../i18n';
import { euRoOf, eulReulOf } from '../utils/josa';
import { lockExempt } from '../utils/appLockExempt';
import { setAppLocked } from '../stores/lockStore';

export function BioGate() {
  const uid = useAuthStore((s) => s.user?.uid);
  const onboarded = useAuthStore((s) => !!s.user?.onboardingDone);
  const pathname = usePathname();
  const path = useRef(pathname);
  path.current = pathname;
  const [locked, setLocked] = useState(false);
  const [name, setName] = useState('생체 인증');
  const asking = useRef(false);
  const leftAt = useRef<number | null>(null);
  const started = useRef(false);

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
        return;
      }
      setName(bioName(sup.kind));
      if (await bioConfirm('밀리터리트래커 잠금 해제')) setLocked(false);
    } finally {
      asking.current = false;
    }
  }, []);

  // 앱을 켰을 때 — 자동 로그인으로 들어온 경우만
  useEffect(() => {
    if (!uid) { setLocked(false); started.current = false; return; }
    if (started.current) return;
    started.current = true;
    if (takeManualLogin()) return;
    appLockOn().then((on) => { if (on) { setLocked(true); unlock(); } });
  }, [uid, unlock]);

  // 나갔다 돌아왔을 때
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') { leftAt.current = Date.now(); return; }
      if (st !== 'active') return;
      const away = leftAt.current ? Date.now() - leftAt.current : 0;
      leftAt.current = null;
      // 운동 중 · 운동 결과 화면에서는 잠그지 않는다(12/21 — 쉬는 동안 다른 앱을 보고 오면 세트마다 잠금이 떴다).
      // 단 세션이 남아 있기만 한 것은 운동 중이 아니다(12/21 5차 · 통11 — 시작만 해 두고 방치하면 최대 12시간 잠금이 안 걸렸다):
      // 최근(30분 안)에 세트를 건드렸거나 휴식 타이머가 돌 때, 방금 끝낸 결과 화면일 때만(utils/appLockExempt.ts)
      const app = useAppStore.getState();
      if (!useAuthStore.getState().user || away < LOCK_AFTER_MS || path.current.startsWith('/routine') || lockExempt(app.session, app.summary, Date.now())) return;
      appLockOn().then((on) => { if (on) { setLocked(true); unlock(); } });
    });
    return () => sub.remove();
  }, [unlock]);

  // 비밀번호 로그인 직후 안내 — 온보딩이 끝난 계정만(첫 화면을 가로막지 않게 조금 뒤에)
  useEffect(() => {
    if (!uid || !onboarded || !takePasswordLogin()) return;
    const t = setTimeout(async () => {
      if (!(await shouldOfferBio(uid))) return;
      const sup = await bioSupport();
      const n = bioName(sup.kind);
      showAlert(tx('{n}{v} 로그인', { n, v: euRoOf(n) }), tx('다음부터 비밀번호 없이 {n}{v} 로그인할 수 있어요. 얼굴 · 지문 정보는 기기에만 있고 앱이나 서버로 오지 않습니다.', { n, v: euRoOf(n) }), [
        { text: '다시 보지 않기', onPress: () => { offerNever(); } },
        { text: '나중에', style: 'cancel', onPress: () => { offerLater(); } },
        {
          text: '켜기',
          onPress: async () => {
            try {
              await enableBioLogin();
              showAlert('켰어요', tx('다음 로그인부터 {n}{v} 쓸 수 있어요. 내 몸 › 설정에서 언제든 끌 수 있습니다.', { n, v: eulReulOf(n) }));
            } catch (e) {
              if (e instanceof BioError && e.code === 'cancel') { offerLater(); return; }
              showAlert('켜지 못했어요', e instanceof BioError ? e.message : '잠시 후 내 몸 › 설정에서 다시 해 주세요.');
            }
          },
        },
      ]);
    }, 1600);
    return () => clearTimeout(t);
  }, [uid, onboarded]);

  // 가림막이 떠 있는 동안 다른 RN Modal(별점 질문 · 종목 추가 · 첫 안내)은 숨는다 — 일반 View 인 가림막 위로 떠서 보이고 눌렸다(12/21 7회차 A · 시14)
  const covering = locked && !!uid;
  useEffect(() => { setAppLocked(covering); }, [covering]);
  useEffect(() => () => setAppLocked(false), []);

  if (!covering) return null;
  return (
    <View style={styles.cover} accessibilityViewIsModal accessibilityLabel={tx('앱 잠금')}>
      <Text style={styles.title}>잠겨 있어요</Text>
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
