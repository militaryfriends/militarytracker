/**
 * 스토어 새 버전 알림 (12/22) — 관리자 › '스토어 최신 버전 알림'에 넣은 버전(appConfig/main.storeIos · storeAndroid)보다
 * 이 기기에 깔린 앱 버전이 낮으면 창을 띄우고, [업데이트] 가 그 기기의 스토어 앱 페이지로 바로 보낸다.
 *  - 코드푸시로 들어가는 화면이라 1.1.2 에 깔린 사람에게도 뜬다(새 네이티브 모듈 없음 — expo-updates 만 쓴다).
 *  - 버전은 앱 빌드에 묻힌 값(Updates.runtimeVersion — app.json runtimeVersion 정책 appVersion) — 코드푸시로 바뀌지 않는다.
 *  - storeForce 면 닫을 수 없다. 아니면 '나중에' → 그 버전은 7일 동안 묻지 않는다(12/25 — 켤 때마다 · 30분 나갔다 올 때마다 다시 떠서
 *    닫은 사람을 계속 막았다). 더 새 버전이 나오면 바로 다시 묻는다. 급한 업데이트는 storeForce 로.
 *  - 운동 중(세션)에는 띄우지 않는다 — 끝나면 뜬다.
 *  - 실시간 — 관리자가 버전을 넣는 순간 켜져 있는 앱에도 뜬다.
 */
import { useEffect, useState } from 'react';
import { Linking, Modal, Platform, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Updates from 'expo-updates';
import { doc, onSnapshot } from 'firebase/firestore';
import { Text } from './Text';
import { db } from '../services/firebase';
import { APP_CONFIG_PATH } from '../services/appConfig';
import { useAppStore } from '../stores/appStore';
import { usePopup } from '../stores/popupStore';
import { STORE_LINKS } from '../config/storeLinks';
import { cmpVersion } from '../utils/version';
import { updateSnoozed, type UpdateLater } from '../utils/askLater';
import { PressableScale } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { t } from '../i18n';

const LATER_KEY = 'mt-store-later-v1';
const IOS_ID = '6827046995';
const ANDROID_ID = 'com.militaryfriends.militarytracker';

async function openStore() {
  // 스토어 앱으로 바로 — 안 되면 웹 주소
  const app = Platform.OS === 'ios' ? `itms-apps://apps.apple.com/app/id${IOS_ID}` : `market://details?id=${ANDROID_ID}`;
  const web = Platform.OS === 'ios' ? STORE_LINKS.ios : STORE_LINKS.android;
  try { await Linking.openURL(app); } catch { Linking.openURL(web).catch(() => {}); }
}

export function StoreUpdate() {
  useThemeMode();
  // runtimeVersion 정책이 appVersion 이라 이 값이 곧 깔린 빌드의 버전(1.1.2 …) — 코드푸시로 바뀌지 않는다
  const current = Updates.runtimeVersion ?? '';
  const [latest, setLatest] = useState('');
  const [force, setForce] = useState(false);
  // undefined = 아직 못 읽음. 읽기 전에는 미룬 것으로 본다 — 닫은 사람에게 켤 때마다 번쩍 떴다 사라지지 않게
  const [later, setLater] = useState<UpdateLater | null | undefined>(undefined);
  const snoozed = later === undefined || updateSnoozed(later, latest, Date.now());
  const inSession = useAppStore((st) => !!st.session);

  useEffect(() => {
    AsyncStorage.getItem(LATER_KEY).then((raw) => setLater(raw ? (JSON.parse(raw) as UpdateLater) : null)).catch(() => setLater(null));
    const key = Platform.OS === 'ios' ? 'storeIos' : 'storeAndroid';
    return onSnapshot(doc(db, ...APP_CONFIG_PATH), (snap) => {
      const v = snap.get(key);
      setLatest(typeof v === 'string' ? v.trim() : '');
      setForce(snap.get('storeForce') === true);
    }, () => {});
  }, []);

  const snooze = () => {
    const next = { v: latest, at: Date.now() };
    setLater(next);
    AsyncStorage.setItem(LATER_KEY, JSON.stringify(next)).catch(() => {});
  };

  const outdated = !!latest && !!current && cmpVersion(latest, current) > 0;
  const visible = outdated && !inSession && (force || !snoozed);
  usePopup(visible);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={() => { if (!force) snooze(); }}>
      <View style={s.overlay}>
        <View style={s.card}>
          <Text style={s.title}>새 버전이 나왔어요</Text>
          <Text style={s.sub}>{`${current} → ${latest}`}</Text>
          <Text style={s.body}>
            {force ? '이 버전부터는 업데이트해야 계속 쓸 수 있어요. 기록은 그대로 남아요.' : '업데이트하면 새 기능과 고친 점이 들어가요. 기록은 그대로 남아요.'}
          </Text>
          <PressableScale style={s.btn} onPress={() => void openStore()} accessibilityRole="button" accessibilityLabel={t('업데이트')}>
            <Text style={s.btnTxt}>{Platform.OS === 'ios' ? 'App Store에서 업데이트' : 'Google Play에서 업데이트'}</Text>
          </PressableScale>
          {force ? null : (
            <PressableScale style={s.later} onPress={snooze} accessibilityRole="button" accessibilityLabel={t('나중에')}>
              <Text style={s.laterTxt}>나중에</Text>
            </PressableScale>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 28 },
  card: { backgroundColor: colors.panel, borderRadius: 28, paddingVertical: 26, paddingHorizontal: 24, width: '100%', maxWidth: 360 },
  title: { fontSize: 20, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 13, fontWeight: '700', color: colors.muted, marginTop: 6 },
  body: { fontSize: 14.5, color: colors.mid, lineHeight: 21, marginTop: 12 },
  btn: { marginTop: 20, backgroundColor: colors.red, borderRadius: 16, paddingVertical: 15, alignItems: 'center' },
  btnTxt: { fontSize: 15.5, fontWeight: '800', color: colors.onRed },
  later: { marginTop: 6, paddingVertical: 12, alignItems: 'center' },
  laterTxt: { fontSize: 14, fontWeight: '600', color: colors.muted },
}));
