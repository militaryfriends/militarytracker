/**
 * 해지 이유(2027-01-01 대표) — 해지가 끝난 사람만 온다 : 구독 화면의 [해지 이유 알려 주기], 오늘 탭에서 한 번 뜨는 창(components/OnceNote.tsx).
 * 해지를 막거나 되돌리라고 하지 않는다. 고르기만 해도, 적기만 해도 보낼 수 있다. 의견과 같은 곳에 모인다(services/feedback.ts, where 'leave').
 */
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../src/components/Text';
import { Body, PrimaryBtn, Screen, TopBar, useSafeBack } from '../src/components/ui';
import { PressableScale, haptic } from '../src/ui';
import { colors, themed, useThemeMode } from '../src/theme';
import { LEAVE_TEXT_MAX, LEAVE_WHERE, LEAVE_WHYS, LEAVE_WHY_KEYS, leaveText, type LeaveWhy } from '../src/data/leaveWhy';
import { sendFeedback } from '../src/services/feedback';
import { markOnce } from '../src/services/onceNote';
import { useAuthStore } from '../src/stores/authStore';
import { showAlert } from '../src/utils/alert';
import { normalizeSub } from '../src/utils/subscription';
import { fmtDate, t, tr } from '../src/i18n';

export default function LeaveWhyScreen() {
  useThemeMode();
  const goBack = useSafeBack('/tabs/home');
  const user = useAuthStore((st) => st.user);
  const sub = normalizeSub(user?.sub);
  const [picked, setPicked] = useState<LeaveWhy[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const text = leaveText(picked, note, tr);
  const until = sub.status === 'canceled' && sub.expiresAt ? fmtDate(new Date(sub.expiresAt), { month: 'long', day: 'numeric' }) : null;

  async function send() {
    if (!user || busy || !text) return;
    setBusy(true);
    try {
      await sendFeedback({ kind: 'etc', text, photos: [], where: LEAVE_WHERE, name: user.displayName ?? '' });
      // 보낸 구독 기간에는 다시 묻지 않는다
      if (sub.expiresAt) await markOnce(user.uid, { leftSent: sub.expiresAt });
      haptic.success();
      setDone(true);
    } catch {
      haptic.error();
      showAlert('보내지 못했어요', '연결을 확인하고 다시 보내 주세요. 쓴 글은 그대로 있어요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <TopBar title="해지 이유" onBack={goBack} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Body>
          {done ? (
            <View style={s.done}>
              <View style={s.tick}><Ionicons name="checkmark" size={30} color={colors.bg} /></View>
              <Text style={s.doneTitle}>알려 주셔서 고마워요</Text>
              <Text style={s.doneSub}>운영자가 직접 읽어요. 답글을 드리면 설정의 '의견 · 오류 보내기'에서 보실 수 있어요.</Text>
              <PrimaryBtn label="확인" onPress={goBack} style={{ alignSelf: 'stretch', marginTop: 24 }} />
            </View>
          ) : (
            <>
              {until ? <Text style={s.fact}>{t('해지는 끝났어요. 더 결제되지 않고, {date}까지는 그대로 쓰시면 돼요.', { date: until })}</Text> : null}
              <Text style={s.q}>어떤 점이 아쉬우셨어요?</Text>
              <Text style={s.sub}>여러 개 고르셔도 돼요.</Text>
              <View style={s.tiles}>
                {LEAVE_WHY_KEYS.map((k) => {
                  const on = picked.includes(k);
                  return (
                    <PressableScale key={k} haptic="select" style={[s.tile, on && s.tileOn]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                      onPress={() => setPicked((v) => (v.includes(k) ? v.filter((x) => x !== k) : [...v, k]))}>
                      <Text style={[s.tileTxt, on && s.tileTxtOn]}>{LEAVE_WHYS[k]}</Text>
                    </PressableScale>
                  );
                })}
              </View>
              <Text style={s.q}>더 하고 싶은 말</Text>
              <Text style={s.sub}>안 적으셔도 돼요.</Text>
              <TextInput value={note} onChangeText={(v) => setNote(v.slice(0, LEAVE_TEXT_MAX))} multiline textAlignVertical="top" style={s.input}
                placeholder={t('예: 집에서 할 운동이 더 많았으면 좋겠어요.')} placeholderTextColor={colors.muted} accessibilityLabel={t('더 하고 싶은 말')} />
              <Text style={s.note}>운영자만 봐요. 앱 버전 · 기기 종류가 함께 전송돼요.</Text>
              <PrimaryBtn label="보내기" loading={busy} disabled={!text} onPress={() => { void send(); }} style={{ marginTop: 18 }} />
            </>
          )}
        </Body>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  fact: { fontSize: 14, lineHeight: 21, color: colors.mid },
  q: { fontSize: 17, fontWeight: '800', color: colors.ink, marginTop: 24 },
  sub: { fontSize: 13, lineHeight: 19, color: colors.muted, marginTop: 3, marginBottom: 12 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: {
    flexBasis: '46%', flexGrow: 1, minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 8,
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line2,
  },
  tileOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  tileTxt: { fontSize: 14, lineHeight: 19, fontWeight: '700', color: colors.mid, textAlign: 'center' },
  tileTxtOn: { color: colors.bg },
  input: {
    minHeight: 110, borderRadius: 14, padding: 14, fontSize: 15, lineHeight: 22, color: colors.ink, minWidth: 0,
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line2,
  },
  note: { fontSize: 12, lineHeight: 18, color: colors.muted, marginTop: 10 },
  done: { alignItems: 'center', paddingTop: 36 },
  tick: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  doneTitle: { fontSize: 21, fontWeight: '800', color: colors.ink, marginTop: 16, textAlign: 'center' },
  doneSub: { fontSize: 14, lineHeight: 21, color: colors.mid, marginTop: 8, textAlign: 'center' },
}));
