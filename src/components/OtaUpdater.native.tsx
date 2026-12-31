/**
 * 코드푸시(EAS Update) 저절로 받기 · 적용 (2026-11-25, SMIS CAMP 앱과 같은 방식 — 설정 문서는 이 앱의 Firebase 에 따로).
 *
 * 기본(app.json updates ON_LOAD)은 켤 때 받기만 하고 '다음에 켤 때' 적용해서, 앱을 잘 안 끄면 2~3번 껐다 켜야 새 코드가 들어갔다.
 *  - 앱을 켤 때 · 다시 앞으로 올 때 새 코드푸시가 있으면 뒤에서 받아 둔다(앞으로 올 때는 10분에 한 번까지).
 *  - 받아 둔 게 있고 앱이 30분 넘게 뒤에 있다 돌아오면 그 자리에서 다시 켜 적용한다(하던 일이 없을 때라).
 *  - 필수 코드푸시(관리자 MY › 관리자 › '방금 올린 코드푸시 모두 적용' — appConfig/main.otaRequiredAfter)면
 *    쓰는 중이어도 바로 받아 '새 버전 적용 중' 을 잠깐 보이고 다시 켠다. 켜져 있는 앱도 실시간으로 알아챈다.
 *    지금 도는 코드가 그 시각보다 새것이면(Updates.createdAt) 아무것도 안 한다 — 다시 켠 뒤 또 켜지는 일이 없다.
 *  - 운동 중(세션)이면 필수라도 운동이 끝날 때까지 미룬다(세트 기록을 잃지 않게).
 */
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Modal, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import * as Updates from 'expo-updates';
import { usePathname } from 'expo-router';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../services/firebase';
import { APP_CONFIG_PATH } from '../services/appConfig';
import { useAppStore } from '../stores/appStore';
import { usePopup } from '../stores/popupStore';
import { deferOtaOn } from '../utils/otaDefer';
import { colors, themed, useThemeMode } from '../theme';

const RESUME_APPLY_MS = 30 * 60 * 1000;
const CHECK_GAP_MS = 10 * 60 * 1000;
const RELOAD_RETRY_MS = 30 * 1000;

export function OtaUpdater() {
  useThemeMode();
  const [applying, setApplying] = useState(false);
  usePopup(applying);
  const requiredAfter = useRef<number | null>(null);
  const fetched = useRef(false);
  const inflight = useRef<Promise<boolean> | null>(null);
  const lastCheck = useRef(0);
  const bgAt = useRef<number | null>(null);
  const pendingRequired = useRef(false);
  const reloading = useRef(false);
  // 12/21 운동 결과 화면(summary)을 보는 중에도 미룬다 — 끝내자마자 다시 켜져 결과 · PR 화면이 사라졌다
  const inSession = useAppStore((st) => !!st.session || !!st.summary);
  const pathname = usePathname();
  const pathRef = useRef(pathname);
  pathRef.current = pathname;
  const applyRef = useRef<(show: boolean) => void>(() => {});

  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;

    const runningAt = Updates.createdAt?.getTime() ?? 0;
    const isRequired = () => requiredAfter.current !== null && runningAt > 0 && runningAt < requiredAfter.current;

    const apply = async (show: boolean) => {
      // 운동 중이면 끝날 때까지 미룬다 — 첫 실행 흐름(인트로 · 가입 · 온보딩) 중에도 그 화면을 벗어날 때까지(온9, 12/21 7회차 B2)
      const st = useAppStore.getState();
      if (st.session || st.summary || deferOtaOn(pathRef.current)) { pendingRequired.current = true; return; }
      // 12/26 다시 켜기는 한 번만 부른다 — 같은 받기를 기다리던 곳(켤 때 · 설정 문서 · 앞으로 올 때)이 끝나는 순간 저마다 불렀다.
      // 안드로이드는 하나로 합치지만 아이폰은 부른 만큼 차례로 다시 켜서, 막 뜨던 새 코드가 다음 다시 켜기에 밀려 꺼질 수 있다.
      if (reloading.current) return;
      reloading.current = true;
      // 불렀는데도 이 코드가 계속 돌고 있으면(다시 켜지지 않았으면) 다음 기회에 또 부를 수 있게 푼다
      setTimeout(() => { reloading.current = false; }, RELOAD_RETRY_MS);
      if (show) setApplying(true);
      try {
        // 다시 켜는 동안 폰이 잠깐 덮는 화면 — 정하지 않으면 흰 바탕에 파란 동그라미다. 이 색은 다시 켜기 직전에 돌던 코드가 정한다(12/25)
        await Updates.reloadAsync({ reloadScreenOptions: { backgroundColor: colors.bg, spinner: { color: colors.ink } } });
      } catch {
        reloading.current = false;
        setApplying(false);
      }
    };
    applyRef.current = (show) => { void apply(show); };

    /** 새 코드푸시가 있으면 받아 둔다 — 받았으면 true.
     *  받는 중에 또 부르면 같은 받기를 기다린다 — 예전엔 '받는 중'이면 바로 false 를 돌려줘서, 새로 깐 앱이 켤 때 받기를 시작한 뒤
     *  설정 문서(필수 적용)가 도착하면 적용을 놓쳤다(12/16 — 첫 실행이 끝까지 옛 코드). */
    const fetchIfAny = async (force: boolean): Promise<boolean> => {
      if (fetched.current) return true;
      if (inflight.current) return inflight.current;
      if (!force && Date.now() - lastCheck.current < CHECK_GAP_MS) return false;
      lastCheck.current = Date.now();
      inflight.current = (async () => {
        try {
          const r = await Updates.checkForUpdateAsync();
          if (!r.isAvailable) return false;
          const f = await Updates.fetchUpdateAsync();
          fetched.current = f.isNew || fetched.current;
          return fetched.current;
        } catch {
          return false;
        } finally {
          inflight.current = null;
        }
      })();
      return inflight.current;
    };

    // 이 필수 시각에 대해 '받을 게 없음'을 이미 확인했으면 다시 묻지 않는다 — 서버(otaNudge)가 설정 문서를 20초마다 건드리므로,
    // 관리자 버튼을 코드푸시보다 늦게 눌러 최신 코드도 '필수 시각보다 오래됨'이 되면 20초마다 확인 요청을 보내게 된다
    let doneFor: number | null = null;
    const onRequiredChange = async () => {
      if (!isRequired() || doneFor === requiredAfter.current) return;
      const at = requiredAfter.current;
      if (await fetchIfAny(true)) void apply(true);
      else doneFor = at;
    };

    // 필수 코드푸시 시각 — 실시간 (로그인 전에도 읽을 수 있게 규칙이 공개 읽기)
    // 12/21 오류로 끊기면 다음에 앞으로 올 때 다시 붙인다(예전엔 그 실행 동안 필수 코드푸시를 못 알아챘다)
    let unsub: (() => void) | null = null;
    const listenConfig = () => {
      unsub = onSnapshot(doc(db, ...APP_CONFIG_PATH), (snap) => {
        const v = snap.get('otaRequiredAfter') as { toMillis?: () => number } | undefined;
        requiredAfter.current = typeof v?.toMillis === 'function' ? v.toMillis() : null;
        void onRequiredChange();
      }, () => { unsub = null; });
    };
    listenConfig();

    // 켤 때 받아 둔다 — 다 받았을 때 필수 적용이면 바로 다시 켠다(설정 문서가 받기보다 먼저 와 있었어도)
    void fetchIfAny(true).then((ok) => { if (ok && isRequired()) void apply(true); });

    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') { bgAt.current = Date.now(); return; }
      if (st !== 'active') return;
      if (!unsub) listenConfig();
      const away = bgAt.current ? Date.now() - bgAt.current : 0;
      bgAt.current = null;
      void (async () => {
        const ok = await fetchIfAny(isRequired());
        if (!ok) return;
        if (isRequired()) void apply(true);
        // 필수가 아니면 탭 첫 화면에 있을 때만 — 쓰던 폼(내 정보 수정 · 코치 입력)을 말없이 날리지 않게(12/21)
        else if (away >= RESUME_APPLY_MS && pathRef.current.startsWith('/tabs')) {
          const a = useAppStore.getState();
          if (!a.session && !a.summary) void apply(false);
        }
      })();
    });

    return () => { unsub?.(); sub.remove(); };
  }, []);

  // 운동 중 · 첫 실행 흐름이라 미뤄 둔 필수 적용 — 운동이 끝나거나 그 화면들을 벗어나면 바로
  const deferPath = deferOtaOn(pathname);
  useEffect(() => {
    if (!inSession && !deferPath && pendingRequired.current) {
      pendingRequired.current = false;
      applyRef.current(true);
    }
  }, [inSession, deferPath]);

  return (
    <Modal visible={applying} transparent animationType="fade" statusBarTranslucent onRequestClose={() => {}}>
      <View style={s.overlay}>
        <View style={s.card}>
          <ActivityIndicator size="large" color={colors.ink} />
          <Text style={s.title}>새 버전 적용 중</Text>
          <Text style={s.sub}>잠시 뒤 앱이 다시 열립니다.</Text>
        </View>
      </View>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.panel, borderRadius: 28, paddingVertical: 28, paddingHorizontal: 32, alignItems: 'center', gap: 10, minWidth: 240 },
  title: { fontSize: 18, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 14, fontWeight: '600', color: colors.mid },
}));
