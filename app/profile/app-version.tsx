/* i18n-skip-file */
/**
 * 관리자 › 스토어 최신 버전 알림 (12/22)
 * 스토어에 새 빌드가 공개되면 여기서 버전을 넣는다 → 그보다 낮은 앱을 쓰는 사람에게 '새 버전이 나왔어요' 창(StoreUpdate)이 뜨고,
 * [업데이트] 가 그 기기의 스토어로 바로 보낸다. iOS · 안드로이드는 심사 · 공개가 따로 끝나니 따로 넣는다.
 * '꼭 업데이트' 를 켜면 창을 닫을 수 없다(옛 버전에 큰 문제가 있을 때만).
 */
import { useEffect, useState } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import { doc, onSnapshot } from 'firebase/firestore';
import { Redirect } from 'expo-router';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { Screen, TopBar, Body, SectionLabel, PrimaryBtn, useSafeBack } from '../../src/components/ui';
import { PressableScale } from '../../src/ui';
import { db } from '../../src/services/firebase';
import { APP_CONFIG_PATH, setStoreLatest } from '../../src/services/appConfig';
import { useAuthStore } from '../../src/stores/authStore';
import { showAlert } from '../../src/utils/alert';
import { isVersion } from '../../src/utils/version';

export default function AppVersionScreen() {
  useThemeMode();
  const goBack = useSafeBack('/tabs/admin');
  const user = useAuthStore((s) => s.user);
  const [live, setLive] = useState({ ios: '', android: '', force: false });
  const [ios, setIos] = useState('');
  const [android, setAndroid] = useState('');
  const [force, setForce] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => onSnapshot(doc(db, ...APP_CONFIG_PATH), (snap) => {
    const v = {
      ios: String(snap.get('storeIos') ?? ''),
      android: String(snap.get('storeAndroid') ?? ''),
      force: snap.get('storeForce') === true,
    };
    setLive(v);
    setLoaded((was) => {
      if (!was) { setIos(v.ios); setAndroid(v.android); setForce(v.force); }
      return true;
    });
  }, () => setLoaded(true)), []);

  if (user && user.role !== 'admin') return <Redirect href="/tabs/home" />;

  function save(next: { ios: string; android: string; force: boolean }, done: string) {
    const uid = user?.uid;
    if (!uid) return;
    const bad = [next.ios, next.android].find((v) => v.trim() && !isVersion(v));
    if (bad !== undefined) { showAlert('버전 형식', '1.1.3 처럼 숫자 세 개로 넣어 주세요. 알림을 끄려면 칸을 비워 두세요.'); return; }
    setSaving(true);
    setStoreLatest(uid, next)
      .then(() => showAlert('저장했습니다', done))
      .catch(() => showAlert('저장하지 못했습니다', '네트워크를 확인하고 다시 시도해주세요.'))
      .finally(() => setSaving(false));
  }

  function confirmSave() {
    const next = { ios: ios.trim(), android: android.trim(), force };
    const lines = [
      next.ios ? `iPhone: ${next.ios} 보다 낮은 앱에 알림` : 'iPhone: 알림 없음',
      next.android ? `Android: ${next.android} 보다 낮은 앱에 알림` : 'Android: 알림 없음',
      next.force ? '꼭 업데이트 — 창을 닫을 수 없어요' : '닫을 수 있는 알림(나중에를 누르면 7일 뒤 다시 떠요)',
    ];
    showAlert('업데이트 알림 저장', `${lines.join('\n')}\n\n스토어에 그 버전이 이미 공개됐나요? 공개 전에 저장하면 스토어에 업데이트가 없어 헷갈려요.`, [
      { text: '취소', style: 'cancel' },
      { text: '저장', onPress: () => save(next, '지금 켜져 있는 앱에도 바로 창이 떠요.') },
    ]);
  }

  return (
    <Screen>
      <TopBar title="스토어 최신 버전 알림" onBack={goBack} />
      <Body>
        <Text style={s.lead}>
          스토어에 새 버전이 공개되면 여기에 그 버전을 넣으세요. 그보다 낮은 앱을 쓰는 사람에게 '새 버전이 나왔어요' 창이 뜨고, 버튼을 누르면 스토어 업데이트 화면으로 바로 가요. 운동 중에는 끝난 뒤에 떠요.
        </Text>
        <View style={s.now}>
          <Text style={s.nowTxt}>{loaded ? `지금 저장된 값 — iPhone ${live.ios || '없음'} · Android ${live.android || '없음'}${live.force ? ' · 꼭 업데이트' : ''}` : '불러오는 중…'}</Text>
        </View>

        <SectionLabel>iPhone (App Store 공개 버전)</SectionLabel>
        <TextInput style={s.input} value={ios} onChangeText={setIos} placeholder="예: 1.1.3 (비우면 알림 없음)"
          placeholderTextColor={colors.placeholder} keyboardType="numbers-and-punctuation" autoCapitalize="none" autoCorrect={false}
          accessibilityLabel="iPhone 최신 버전" />
        <SectionLabel>Android (Google Play 공개 버전)</SectionLabel>
        <TextInput style={s.input} value={android} onChangeText={setAndroid} placeholder="예: 1.1.3 (비우면 알림 없음)"
          placeholderTextColor={colors.placeholder} keyboardType="numbers-and-punctuation" autoCapitalize="none" autoCorrect={false}
          accessibilityLabel="Android 최신 버전" />

        <View style={s.chips}>
          {([false, true] as const).map((f) => (
            <PressableScale key={String(f)} haptic="select" onPress={() => setForce(f)} style={[s.chip, force === f && s.chipOn]}
              accessibilityRole="button" accessibilityState={{ selected: force === f }}>
              <Text style={[s.chipTxt, force === f && s.chipTxtOn]}>{f ? '꼭 업데이트(닫기 없음)' : '권장(나중에 가능)'}</Text>
            </PressableScale>
          ))}
        </View>

        <PrimaryBtn label="저장하고 알림 보내기" onPress={confirmSave} loading={saving} disabled={!loaded} style={{ marginTop: 8 }} />
        {(live.ios || live.android) ? (
          <PressableScale style={s.off} onPress={() => showAlert('알림 끄기', '두 기기 모두 업데이트 창을 그만 띄울까요?', [
            { text: '취소', style: 'cancel' },
            { text: '끄기', style: 'destructive', onPress: () => { setIos(''); setAndroid(''); setForce(false); save({ ios: '', android: '', force: false }, '업데이트 창이 더 이상 뜨지 않아요.'); } },
          ])} accessibilityRole="button">
            <Text style={s.offTxt}>알림 끄기</Text>
          </PressableScale>
        ) : null}
      </Body>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  lead: { fontSize: 13, color: colors.mid, lineHeight: 20, marginTop: 4 },
  now: { marginTop: 14, backgroundColor: colors.panel2, borderRadius: 14, padding: 12 },
  nowTxt: { fontSize: 12.5, color: colors.muted, fontWeight: '600' },
  input: {
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2, borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.ink, marginBottom: 4,
  },
  chips: { flexDirection: 'row', gap: 8, marginTop: 16, marginBottom: 12, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, borderWidth: 1, borderColor: colors.line2 },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipTxt: { fontSize: 13, fontWeight: '600', color: colors.mid },
  chipTxtOn: { color: colors.bg },
  off: { alignSelf: 'center', marginTop: 16, padding: 8 },
  offTxt: { fontSize: 13.5, color: colors.muted, fontWeight: '600', textDecorationLine: 'underline' },
}));
