/**
 * 내 식단(12/23) — 평소 먹을 끼니를 적어 두는 칸. 예전 '하루 식단 · 오늘 구성'은 아침에 만들면 그날 준비할 시간이 없는 '오늘의 식단'이었다.
 *  · 끼니마다 직접 적고 언제든 고친다(끼니 더하기 · 빼기). AI 로 한 번에 채우는 건 버튼 하나(구독) — 채운 뒤에도 내 것처럼 고친다.
 *  · 여기 적은 끼니는 위 식단 기록에서 '이대로 먹었어요' 한 번으로 기록된다(그 끼니에 아직 기록이 없을 때).
 * 기기에만 저장된다(예전 하루 식단과 같은 자리 — appStore.diet).
 */
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, StyleSheet, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { colors, themed, useThemeMode } from '../../theme';
import { PressableScale, PRESS_SCALE, haptic } from '../../ui';
import { MEAL_SLOTS } from '../../services/mealService';
import { usePopup } from '../../stores/popupStore';
import { useAppLocked } from '../../stores/lockStore';
import type { DietPlan, MealItem } from '../../types';
import { hasAvoid, leftOut, menuToEat } from '../../utils/myPlan';
import { t } from '../../i18n';

const BLANK: MealItem[] = [{ t: '아침', m: '', k: '' }, { t: '점심', m: '', k: '' }, { t: '저녁', m: '', k: '' }];

export function MyPlan({ plan, avoid = null, onChange, onAi, aiBusy, canAi, mess }: {
  plan: DietPlan | null;
  /** 지금의 못 먹는 음식 — 들어 있는 끼니에 한 줄 알린다(글은 고치지 않는다) */
  avoid?: RegExp | null;
  onChange: (next: DietPlan | null) => void;
  /** AI 로 채우기 — 구독이 없으면 부르는 쪽이 구독 화면으로 보낸다 */
  onAi: () => void;
  aiBusy: boolean;
  canAi: boolean;
  /** 부대 급식 — AI 가 아니라 양을 맞춰 채운다 */
  mess?: boolean;
}) {
  useThemeMode();
  const [edit, setEdit] = useState<{ i: number; t: string; m: string; k: string } | null>(null);
  usePopup(!!edit);
  const locked = useAppLocked();
  const meals = plan?.meals ?? [];

  const put = (next: MealItem[]) => onChange(next.length ? { ...(plan ?? { tip: '' }), meals: next, tip: plan?.tip ?? '', createdAt: plan?.createdAt ?? new Date().toISOString() } : null);

  function saveEdit() {
    if (!edit) return;
    const row: MealItem = { t: edit.t.trim().slice(0, 10) || '간식', m: edit.m.trim().slice(0, 200), k: edit.k.trim().slice(0, 60) };
    const next = [...meals];
    if (edit.i >= next.length) next.push(row);
    else next[edit.i] = row;
    haptic.success();
    put(next);
    setEdit(null);
  }
  function removeEdit() {
    if (!edit) return;
    put(meals.filter((_, j) => j !== edit.i));
    setEdit(null);
  }

  return (
    <View>
      {meals.length === 0 ? (
        <View style={s.empty}>
          <Text style={s.emptyTxt}>평소 먹을 식단을 적어 두세요. 기록할 때 '이대로 먹었어요' 한 번이면 돼요.</Text>
          <View style={s.emptyBtns}>
            <PressableScale style={s.ghost} onPress={() => { put(BLANK); setEdit({ i: 0, ...BLANK[0] }); }} accessibilityRole="button">
              <Text style={s.ghostTxt}>직접 적기</Text>
            </PressableScale>
            <PressableScale style={[s.ghost, s.solid]} onPress={onAi} disabled={aiBusy} accessibilityRole="button">
              {aiBusy ? <ActivityIndicator size="small" color={colors.bg} /> : <Text style={[s.ghostTxt, s.solidTxt]}>{mess ? (canAi ? '부대 급식에 맞춰 채우기' : '부대 급식에 맞추기 · 구독') : canAi ? 'AI로 채우기' : 'AI로 채우기 · 구독'}</Text>}
            </PressableScale>
          </View>
        </View>
      ) : (
        <>
          {meals.map((m, i) => (
            <PressableScale key={i} scaleTo={PRESS_SCALE.card} style={s.row} onPress={() => setEdit({ i, ...m })}
              accessibilityRole="button" accessibilityHint={t('누르면 고칠 수 있어요')}>
              <View style={s.tWrap}><Text style={s.t}>{m.t}</Text></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[s.m, !m.m && s.mEmpty]}>{m.m || '눌러서 적기'}</Text>
                {m.k ? <Text style={s.k}>{m.k}</Text> : null}
                {leftOut(m.m, avoid) ? <Text style={s.k}>{menuToEat(m.m, avoid) ? t('{v} 빼고 권해요', { v: leftOut(m.m, avoid) }) : '못 먹는 음식이라 권하지 않아요'}</Text> : null}
              </View>
              <Ionicons name="create-outline" size={16} color={colors.muted} />
            </PressableScale>
          ))}
          {plan?.tip && !hasAvoid(plan.tip, avoid) ? <View style={s.tip}><Text style={s.tipTxt}>{plan.tip}</Text></View> : null}
          <View style={s.foot}>
            <PressableScale style={s.footBtn} onPress={() => setEdit({ i: meals.length, t: MEAL_SLOTS.find((x) => !meals.some((m) => m.t === x)) ?? '간식', m: '', k: '' })} accessibilityRole="button">
              <Ionicons name="add" size={15} color={colors.ink} />
              <Text style={s.footTxt}>끼니 더하기</Text>
            </PressableScale>
            <PressableScale style={s.footBtn} onPress={onAi} disabled={aiBusy} accessibilityRole="button">
              {aiBusy ? <ActivityIndicator size="small" color={colors.ink} /> : (
                <>
                  <Ionicons name="sparkles-outline" size={14} color={colors.ink} />
                  <Text style={s.footTxt}>{mess ? (canAi ? '다시 채우기' : '부대 급식에 맞추기 · 구독') : canAi ? 'AI로 다시 채우기' : 'AI로 채우기 · 구독'}</Text>
                </>
              )}
            </PressableScale>
          </View>
        </>
      )}

      <Modal visible={!!edit && !locked} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setEdit(null)}>
        <KeyboardAvoidingView style={s.dim} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={s.card}>
            <Text style={s.title}>{edit && edit.i >= meals.length ? '끼니 더하기' : '끼니 고치기'}</Text>
            <View style={s.chips}>
              {MEAL_SLOTS.map((x) => (
                <PressableScale key={x} haptic="select" style={[s.chip, edit?.t === x && s.chipOn]} onPress={() => edit && setEdit({ ...edit, t: x })}
                  accessibilityRole="radio" accessibilityState={{ selected: edit?.t === x }}>
                  <Text style={[s.chipTxt, edit?.t === x && s.chipTxtOn]}>{x}</Text>
                </PressableScale>
              ))}
            </View>
            <TextInput value={edit?.m ?? ''} onChangeText={(v) => edit && setEdit({ ...edit, m: v })} multiline textAlignVertical="top"
              placeholder={t('예: 닭가슴살 150g, 현미밥 1공기, 샐러드')} placeholderTextColor={colors.placeholder} style={s.input}
              accessibilityLabel={t('메뉴')} />
            <TextInput value={edit?.k ?? ''} onChangeText={(v) => edit && setEdit({ ...edit, k: v })}
              placeholder={t('메모 (선택) 예: 약 600kcal · 단백질 45g')} placeholderTextColor={colors.placeholder} style={[s.input, s.inputOne]}
              accessibilityLabel={t('메모')} />
            <Text style={s.note}>쉼표로 나눠 적으면 기록할 때 음식별로 계산돼요.</Text>
            <View style={s.btns}>
              {edit && edit.i < meals.length ? (
                <PressableScale style={s.del} onPress={removeEdit} accessibilityRole="button" accessibilityLabel={t('이 끼니 빼기')}>
                  <Ionicons name="trash-outline" size={18} color={colors.ink} />
                </PressableScale>
              ) : null}
              <PressableScale style={s.cancel} onPress={() => setEdit(null)} accessibilityRole="button"><Text style={s.cancelTxt}>취소</Text></PressableScale>
              <PressableScale style={s.save} onPress={saveEdit} accessibilityRole="button"><Text style={s.saveTxt}>저장</Text></PressableScale>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  empty: { borderRadius: 20, padding: 18, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line },
  emptyTxt: { fontSize: 13.5, color: colors.mid, lineHeight: 20 },
  emptyBtns: { flexDirection: 'row', gap: 8, marginTop: 14 },
  ghost: { flex: 1, minHeight: 46, borderRadius: 23, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  ghostTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  solid: { backgroundColor: colors.ink, borderColor: colors.ink },
  solidTxt: { color: colors.bg },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.panel, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: colors.line, marginBottom: 8 },
  tWrap: { backgroundColor: colors.panel3, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, alignSelf: 'flex-start' },
  t: { fontSize: 11, fontWeight: '700', color: colors.mid },
  m: { fontSize: 14, fontWeight: '600', color: colors.ink, lineHeight: 20 },
  mEmpty: { color: colors.muted, fontWeight: '400' },
  k: { fontSize: 11.5, color: colors.muted, marginTop: 3 },
  tip: { backgroundColor: colors.panel2, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: colors.line, marginBottom: 8 },
  tipTxt: { fontSize: 13, color: colors.mid, lineHeight: 20 },
  foot: { flexDirection: 'row', gap: 8, marginTop: 2 },
  footBtn: { flex: 1, flexDirection: 'row', gap: 6, minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  footTxt: { fontSize: 13, fontWeight: '700', color: colors.ink },

  dim: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', padding: 22 },
  card: { backgroundColor: colors.panel, borderRadius: 26, padding: 20, width: '100%', maxWidth: 420, alignSelf: 'center' },
  title: { fontSize: 17, fontWeight: '800', color: colors.ink },
  chips: { flexDirection: 'row', gap: 6, marginTop: 14 },
  chip: { flex: 1, minHeight: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipTxt: { fontSize: 13, fontWeight: '700', color: colors.mid },
  chipTxtOn: { color: colors.bg },
  input: { minHeight: 84, borderRadius: 16, padding: 12, fontSize: 15, lineHeight: 21, color: colors.ink, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line, marginTop: 12 },
  inputOne: { minHeight: 46 },
  note: { fontSize: 11.5, color: colors.muted, marginTop: 8 },
  btns: { flexDirection: 'row', gap: 8, marginTop: 16 },
  del: { width: 48, minHeight: 48, borderRadius: 16, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  cancel: { flex: 1, minHeight: 48, borderRadius: 16, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  cancelTxt: { fontSize: 14.5, fontWeight: '700', color: colors.ink },
  save: { flex: 1, minHeight: 48, borderRadius: 16, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  saveTxt: { fontSize: 14.5, fontWeight: '800', color: colors.bg },
}));
