/**
 * 코치가 기억하는 것(12/14) — 대화에서 회원이 말한 사실을 코치가 다음 답에도 쓴다. 여기서 보고 한 줄씩 · 전부 지운다.
 * 들어오는 곳: 코치 화면 오른쪽 위 ⋯ · 답 아래 '기억함' 줄 · 설정 › AI 데이터.
 * 저장은 서버(coachMemory/{uid}), 읽기 · 지우기는 src/services/coachMemory.ts.
 */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale } from '../../src/ui';
import { Screen, TopBar, useSafeBack } from '../../src/components/ui';
import { showAlert } from '../../src/utils/alert';
import { clearCoachMemory, forgetCoachNote, loadCoachMemory, type CoachNote } from '../../src/services/coachMemory';
import { fmtDate, t } from '../../src/i18n';

export default function CoachMemoryScreen() {
  useThemeMode();
  const goBack = useSafeBack('/tabs/coach');
  const [notes, setNotes] = useState<CoachNote[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    loadCoachMemory()
      .then((n) => setNotes([...n].reverse()))
      .catch(() => { setFailed(true); setNotes((v) => v ?? []); });
  }, []);
  useEffect(load, [load]);

  function forget(n: CoachNote) {
    setNotes((v) => (v ?? []).filter((x) => x !== n));
    forgetCoachNote(n).catch(() => {
      showAlert('지우지 못했어요', '네트워크를 확인하고 다시 해 주세요.');
      load();
    });
  }

  function clearAll() {
    showAlert('코치 기억을 모두 지울까요?', '지운 내용은 되돌릴 수 없어요. 코치는 앞으로 대화에서 다시 배워 갑니다.', [
      { text: '취소', style: 'cancel' },
      {
        text: '모두 지우기',
        style: 'destructive',
        onPress: () => {
          setNotes([]);
          clearCoachMemory().catch(() => {
            showAlert('지우지 못했어요', '네트워크를 확인하고 다시 해 주세요.');
            load();
          });
        },
      },
    ]);
  }

  const when = (at: string) => {
    const d = new Date(`${at}T12:00:00`);
    return Number.isFinite(d.getTime()) ? fmtDate(d, { month: 'short', day: 'numeric' }) : at;
  };

  return (
    <Screen>
      <TopBar title="코치가 기억하는 것" onBack={goBack} />
      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        <Text style={s.lead}>
          대화에서 말씀하신 것 중 다음 답에도 필요한 것(아픈 곳 · 못 먹는 음식 · 운동할 수 있는 시간 등)을 코치가 기억해 둡니다. 틀리거나 지금은 아닌 것은 지워 주세요.
        </Text>
        {notes === null ? (
          <ActivityIndicator color={colors.mid} style={{ marginTop: 32 }} />
        ) : notes.length === 0 ? (
          <View style={s.empty}>
            <Text style={s.emptyTxt}>
              {failed ? '불러오지 못했어요. 네트워크를 확인하고 다시 열어 주세요.' : '아직 기억하는 것이 없어요. 코치에게 "무릎이 안 좋아요", "평일엔 저녁 9시 이후만 돼요"처럼 말하면 여기에 남습니다.'}
            </Text>
          </View>
        ) : (
          <View style={s.card}>
            {notes.map((n, i) => (
              <View key={`${n.at}|${n.t}`} style={[s.row, i > 0 && s.rowLine]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.note}>{n.t}</Text>
                  <Text style={s.date}>{when(n.at)}</Text>
                </View>
                <PressableScale hitSlop={15} onPress={() => forget(n)} accessibilityRole="button"
                  accessibilityLabel={t('지우기: {t}', { t: n.t })}>
                  <Ionicons name="close" size={18} color={colors.muted} />
                </PressableScale>
              </View>
            ))}
          </View>
        )}
        {notes && notes.length > 0 ? (
          <PressableScale style={s.clear} onPress={clearAll} accessibilityRole="button">
            <Text style={s.clearTxt}>모두 지우기</Text>
          </PressableScale>
        ) : null}
        <Text style={s.foot}>기억한 내용은 이 계정의 서버에 저장되고, 코치에게 질문할 때 함께 외부 AI 서비스(Anthropic)로 전송됩니다. 계정을 삭제하면 함께 지워집니다.</Text>
      </ScrollView>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  body: { paddingHorizontal: 20, paddingBottom: 48, gap: 14 },
  lead: { fontSize: 13.5, color: colors.mid, lineHeight: 20 },
  empty: {
    borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed', borderRadius: 20, padding: 20,
  },
  emptyTxt: { fontSize: 13, color: colors.muted, lineHeight: 20 },
  card: {
    backgroundColor: colors.panel, borderRadius: 22, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 16,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  note: { fontSize: 14.5, color: colors.ink, fontWeight: '600', lineHeight: 20 },
  date: { fontSize: 11.5, color: colors.muted, marginTop: 3 },
  clear: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 16 },
  clearTxt: { fontSize: 13, color: colors.wrong, fontWeight: '600' },
  foot: { fontSize: 11.5, color: colors.muted, lineHeight: 17 },
}));
