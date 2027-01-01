/**
 * 유산소 바꾸기(1/1 회원 의견: "런닝머신 인클라인 설정 불가능하여 다른 유산소로 대체하기를 원합니다").
 * 오늘 탭의 유산소는 우리가 하나를 골라 보여 주는데, 그 기구가 없거나 경사가 안 되면 바꿀 길이 없었다.
 * 고른 것은 오늘 탭 · 루틴 목록에 계속 보인다(appStore.cardioPick, 기기에만). 추천을 다시 고르면 추천으로 돌아간다.
 */
import { useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './Text';
import { PressableScale, haptic } from '../ui';
import { colors, themed, useThemeMode } from '../theme';
import { MACHINE_LABEL, cardioKcalRange, cardioMinutes } from '../data/cardio';
import type { Joint } from '../data/joints';
import { useAppStore } from '../stores/appStore';
import { usePopup } from '../stores/popupStore';
import { useAppLocked } from '../stores/lockStore';
import { cardioChoices, type CardioRec } from '../utils/cardioRec';
import { t, tr } from '../i18n';

export function CardioSwap({ now, rec, pain, onPicked }: {
  /** 지금 보고 있는 유산소 */
  now: string;
  rec: CardioRec;
  pain: readonly Joint[];
  onPicked: (id: string) => void;
}) {
  useThemeMode();
  const [open, setOpen] = useState(false);
  const on = rec.routine.id === now;
  const list = cardioChoices(pain);
  // 아픈 곳이 있어 지금은 고를 수 없는 것을 보고 있으면 단추를 내지 않는다
  if (!on && !list.some((c) => c.id === now)) return null;
  const pick = (id: string) => {
    haptic.select();
    useAppStore.getState().pickCardio(id === rec.base.id ? null : id);
    setOpen(false);
    onPicked(id);
  };
  const label = on ? '다른 유산소로 바꾸기' : '오늘 탭에 이걸로 보이기';
  return (
    <>
      <PressableScale style={s.btn} hitSlop={6} onPress={() => (on ? setOpen(true) : pick(now))}
        accessibilityRole="button" accessibilityLabel={tr(label)}>
        <Ionicons name={on ? 'swap-horizontal' : 'checkmark'} size={16} color={colors.ink} />
        <Text style={s.btnTxt} numberOfLines={2}>{label}</Text>
      </PressableScale>
      {open ? <Sheet now={now} rec={rec} sore={list.every((c) => c.low)} list={list} onPick={pick} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function Sheet({ now, rec, sore, list, onPick, onClose }: {
  now: string; rec: CardioRec; sore: boolean; list: ReturnType<typeof cardioChoices>; onPick: (id: string) => void; onClose: () => void;
}) {
  useThemeMode();
  usePopup(true);
  const locked = useAppLocked();
  const insets = useSafeAreaInsets();
  const w = parseFloat(String(useAppStore((st) => st.profile?.weight) ?? ''));
  return (
    <Modal visible={!locked} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={s.dim}>
        <PressableScale haptic={false} scaleTo={1} style={s.dimTap} onPress={onClose} accessibilityLabel={tr('닫기')} />
        <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 6 }]}>
          <View style={s.head}>
            <View style={{ flex: 1 }}>
              <Text style={s.title} accessibilityRole="header">다른 유산소로 바꾸기</Text>
              <Text style={s.sub}>{sore ? '아픈 곳이 있는 동안은 부담이 적은 것만 보여요. 고른 유산소는 오늘 탭에 계속 보여요.' : '고른 유산소는 오늘 탭에 계속 보여요. 언제든 다시 바꿀 수 있어요.'}</Text>
            </View>
            <PressableScale hitSlop={12} onPress={onClose} accessibilityRole="button" accessibilityLabel={tr('닫기')}>
              <Ionicons name="close" size={22} color={colors.mid} />
            </PressableScale>
          </View>
          <ScrollView style={s.scroll} contentContainerStyle={s.scrollInner} showsVerticalScrollIndicator={false}>
            {list.map((c) => {
              const mine = c.id === now;
              const [k1, k2] = cardioKcalRange(c, Number.isFinite(w) ? w : null);
              const sets = [...new Set(c.steps.map((x) => tr(x.set)))].join(' ↔ ');
              const tag = c.id === rec.base.id ? tr('추천') : '';
              return (
                <PressableScale key={c.id} style={[s.row, mine && s.rowOn]} onPress={() => (mine ? onClose() : onPick(c.id))}
                  accessibilityRole="button" accessibilityState={{ selected: mine }}
                  accessibilityLabel={[tr(c.name), tag, tr(MACHINE_LABEL[c.machine]), sets].filter(Boolean).join(', ')}>
                  <View style={{ flex: 1 }}>
                    <View style={s.nameRow}>
                      <Text style={s.name}>{c.name}</Text>
                      {tag ? <Text style={s.tag}>추천</Text> : null}
                    </View>
                    <Text noTr style={s.meta}>{t('{min}분 · {sets} · 약 {k1}~{k2}kcal', { min: cardioMinutes(c), sets, k1, k2 })}</Text>
                  </View>
                  <Ionicons name={mine ? 'checkmark-circle' : 'chevron-forward'} size={mine ? 20 : 16} color={mine ? colors.ink : colors.muted} />
                </PressableScale>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  btn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, minHeight: 46, marginTop: 12, paddingHorizontal: 14,
    borderRadius: 13, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line2,
  },
  btnTxt: { fontSize: 14, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  dim: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  dimTap: { flex: 1, minHeight: 40 },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 18, paddingHorizontal: 18, maxHeight: '88%' },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { fontSize: 18, fontWeight: '800', color: colors.ink },
  sub: { fontSize: 12.5, lineHeight: 18, color: colors.muted, marginTop: 3 },
  scroll: { flexGrow: 0, marginTop: 14 },
  scrollInner: { paddingBottom: 8, gap: 8 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 14,
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line,
  },
  rowOn: { borderColor: colors.ink },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  name: { fontSize: 14.5, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  tag: { fontSize: 11, fontWeight: '800', color: colors.mid },
  meta: { fontSize: 12, lineHeight: 17, color: colors.muted, marginTop: 3, fontVariant: ['tabular-nums'] },
}));
