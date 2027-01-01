/**
 * 온보딩 — 질문 하나에 화면 하나(12단계 "투자형" 온보딩, 대표 피드백 10/31 1절).
 * 숫자 칸은 화면에 들어오면 바로 키패드가 뜨고(autoFocus), 키패드의 '완료'가 '다음'을 누른다 — 키패드가 다음 버튼을 가려도 막히지 않게.
 */
import { useEffect, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { TextInput, View } from 'react-native';
import { Text } from '../Text';
import type { TextInputInstance } from 'react-native';
import { colors, useThemeMode } from '../../theme';
import type { FocusPart, UserProfile } from '../../types';
import { Opt, StepHead, type Update } from './basicSteps';
import { o } from './styles';
import { EquipPicker, defaultEquip, equipFits } from './EquipPicker';
import { DaysPicker } from './DaysPicker';
import { PressableScale, Segmented } from '../../ui';
import { t } from '../../i18n';
import { JOINTS, jointName, type Joint } from '../../data/joints';
import { MINUTES } from '../../utils/todayFit';
import { WEEK_LABEL, WEEK_ORDER } from '../../utils/nudge';
import { togglePtDay } from '../../utils/pt';

export function StepSex({ p, update, num, total }: { p: UserProfile; update: Update; num: number; total: number }) {
  useThemeMode();
  return (
    <View>
      <StepHead num={num} total={total} q="성별을 알려주세요" desc="몸을 계산하는 공식과 3D 몸이 달라져요." />
      <Opt label="남성" on={p.sex === 'male'} onPress={() => update('sex', 'male')} />
      <Opt label="여성" on={p.sex === 'female'} onPress={() => update('sex', 'female')} />
    </View>
  );
}

/** 숫자 하나 — 나이 · 키 · 체중 */
export function StepNumber({
  num, total, q, desc, value, onChange, unit, placeholder, decimal = false, error, onSubmit,
}: {
  num: number; total: number; q: string; desc?: string; value: string; onChange: (v: string) => void;
  unit: string; placeholder: string; decimal?: boolean; error?: string | null; onSubmit: () => void;
}) {
  useThemeMode();
  const ref = useRef<TextInputInstance>(null);
  // 단계가 바뀌어 다시 그려질 때도 키패드를 띄운다
  useEffect(() => {
    const timer = setTimeout(() => ref.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, [q]);
  return (
    <View>
      <StepHead num={num} total={total} q={q} desc={desc} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <TextInput
          ref={ref}
          style={[o.input, { flex: 1, fontSize: 28, fontWeight: '700', paddingVertical: 16 }, error ? o.inputErr : null]}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
          returnKeyType="next"
          inputAccessoryViewButtonLabel={t('다음')}
          value={value}
          onChangeText={onChange}
          onSubmitEditing={onSubmit}
          accessibilityLabel={q.replace(/\n/g, ' ')}
          maxLength={5}
        />
        <Text style={{ fontSize: 18, fontWeight: '700', color: colors.mid, minWidth: 36 }}>{unit}</Text>
      </View>
      {error ? <Text style={o.err}>{error}</Text> : null}
    </View>
  );
}

export function StepLevel({ p, update, num, total }: { p: UserProfile; update: Update; num: number; total: number }) {
  useThemeMode();
  return (
    <View>
      <StepHead num={num} total={total} q={'운동 경력이\n어느 정도인가요?'} desc="경력에 맞춰 세트 수와 강도가 달라져요." />
      <Opt label="입문" sub="운동을 시작한 지 3개월이 안 됐어요" on={p.level === 1} onPress={() => update('level', 1)} />
      <Opt label="중급" sub="부위를 나눠서 꾸준히 해 봤어요" on={p.level === 2} onPress={() => update('level', 2)} />
      <Opt label="상급" sub="바벨 · 덤벨 운동이 중심이에요" on={p.level === 3} onPress={() => update('level', 3)} />
    </View>
  );
}

/**
 * 장소 + (1/1) PT 도 받고 있나. 장소는 하나만 고르지만 PT 는 그 위에 더하는 것이라 체크 칸으로 따로 둔다 —
 * PT 를 받아도 혼자 하는 날에는 헬스장이나 집 기구로 루틴을 짜야 한다. 질문 수를 늘리지 않으려고 같은 화면에 둔다(대표 1/1).
 */
export function StepPlace({ p, update, num, total, ptWeek, onPtWeek }: {
  p: UserProfile; update: Update; num: number; total: number; ptWeek: (number | null)[] | null; onPtWeek: (w: (number | null)[] | null) => void;
}) {
  useThemeMode();
  // 장소를 바꾸면 기구 목록도 새 장소 기본값으로(헬스장 목록이 홈트에 남으면 덤벨만 있는 걸로 읽힌다)
  const pick = (env: 'gym' | 'home') => {
    if (p.env !== env || !equipFits(env, p.equip)) update('equip', defaultEquip(env));
    update('env', env);
  };
  // 켰는데 아직 요일을 안 골랐을 수 있다 — 요일이 없으면 저장되지 않으니(안 받는 것과 같다) 펼친 상태만 따로 기억한다
  const [ptOpen, setPtOpen] = useState(!!ptWeek);
  const togglePt = () => { if (ptOpen) onPtWeek(null); setPtOpen(!ptOpen); };
  return (
    <View>
      <StepHead num={num} total={total} q={'어디서 운동하나요?'} />
      <Opt label="헬스장" sub="바벨 · 머신 · 케이블" on={p.env === 'gym'} onPress={() => pick('gym')} />
      <Opt label="홈트레이닝" sub="맨몸 · 덤벨 · 밴드" on={p.env === 'home'} onPress={() => pick('home')} />
      <PressableScale haptic="select" style={[o.chip, o.ptRow, ptOpen && o.optOn]} onPress={togglePt} accessibilityRole="checkbox" accessibilityState={{ checked: ptOpen }}>
        <Ionicons name={ptOpen ? 'checkbox' : 'square-outline'} size={20} color={ptOpen ? colors.ink : colors.muted} />
        <Text style={[o.optTxt, ptOpen && o.optTxtOn]}>PT도 받고 있어요</Text>
      </PressableScale>
      {ptOpen ? (
        <>
          <Text style={[o.label, { marginTop: 10 }]}>PT 받는 요일</Text>
          <View style={[o.chipRow, { flexWrap: 'nowrap', gap: 5 }]}>
            {WEEK_ORDER.map((d) => {
              const on = ptWeek?.[d] != null;
              return (
                <PressableScale haptic="select" key={d} style={[o.chip, { flex: 1, paddingHorizontal: 0, alignItems: 'center' }, on && o.chipOn]}
                  onPress={() => onPtWeek(togglePtDay(ptWeek, d))} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={t('{WEEK_LABEL}요일 PT', { WEEK_LABEL: t(WEEK_LABEL[d]) })}>
                  <Text style={[o.chipTxt, on && o.chipOnTxt]} numberOfLines={1} maxFontSizeMultiplier={1.15}>{WEEK_LABEL[d]}</Text>
                </PressableScale>
              );
            })}
          </View>
          <Text style={[o.desc, { marginTop: 6, marginBottom: 0 }]}>PT 받은 날도 이번 주 횟수에 같이 세요. 요일과 시간은 나중에 바꿀 수 있어요.</Text>
        </>
      ) : null}
    </View>
  );
}

/** 운동 장소 다음 한 화면 — 가진 기구. 헬스장은 "일반 헬스장이에요"를 누르면 바로 다음 */
export function StepEquip({ p, update, num, total, onNext }: { p: UserProfile; update: Update; num: number; total: number; onNext: () => void }) {
  useThemeMode();
  const gym = p.env === 'gym';
  return (
    <View>
      <StepHead num={num} total={total} q={gym ? '어떤 헬스장인가요?' : '집에 있는 기구를\n모두 골라 주세요'}
        desc={gym ? '없는 기구가 필요한 운동은 루틴에 넣지 않아요. 나중에 운동 탭에서 바꿀 수 있어요.' : '나중에 운동 탭에서 바꿀 수 있어요.'} />
      <EquipPicker env={p.env} equip={p.equip} onChange={(v) => update('equip', v)}
        onGeneralGym={() => setTimeout(onNext, 180)} />
    </View>
  );
}

/** 넉넉 + 세 칸 — 다섯 칸이면 320 폭에서 영어 · 중국어 글자('50 min')가 잘렸다. 50분은 보통 루틴 길이와 비슷해 줄어드는 것이 거의 없어 뺐다 */
const ONBOARD_MINUTES: readonly number[] = MINUTES.filter((m) => m <= 40).sort((a, b) => b - a);
/**
 * 주 운동 일수. onMins 를 주면(처음 가입) 그 아래에 한 번에 쓸 수 있는 시간도 같이 묻는다 — 며칠 · 얼마나는 한 생각이라 질문을 하나 더 늘리지 않는다(12/25).
 * 시간 칸은 운동 조절의 '쓸 수 있는 시간'과 같은 모양 · 같은 값이다. 기본은 '넉넉'(줄이지 않음)라 그대로 넘겨도 된다.
 */
export function StepDays({ p, update, num, total, mins, onMins }: {
  p: UserProfile; update: Update; num: number; total: number; mins?: number | null; onMins?: (m: number | null) => void;
}) {
  useThemeMode();
  return (
    <View>
      <StepHead num={num} total={total} q={'일주일에 며칠\n운동할 수 있나요?'} desc="무리 없이 지킬 수 있는 날짜로 골라 주세요." />
      <DaysPicker value={p.days} onChange={(d) => update('days', d)} />
      {onMins ? (
        <>
          <Text style={[o.label, { marginTop: 18, marginBottom: 8 }]}>한 번에 쓸 수 있는 시간</Text>
          <Segmented label={t('한 번에 쓸 수 있는 시간')} value={String(mins ?? 0)} onChange={(v) => onMins(v === '0' ? null : Number(v))}
            options={[{ value: '0', label: t('넉넉') }, ...ONBOARD_MINUTES.map((m) => ({ value: String(m), label: t('{n}분', { n: m }) }))]} />
          {mins != null ? <Text style={[o.desc, { marginTop: 8, marginBottom: 0 }]}>운동할 때마다 이 시간에 맞춰 휴식 · 세트 · 종목을 줄여요. 운동 조절에서 바꿀 수 있어요.</Text> : null}
        </>
      ) : null}
    </View>
  );
}

/**
 * 아픈 곳(12/25 대표: "아픈 곳이 있나요? 없으면 넘기기") — 운동 조절의 '아픈 곳'과 같은 여덟 곳, 같은 규칙.
 * 아무것도 안 고르면 '없어요'다(아래 버튼이 그 말이 된다).
 */
export function StepPain({ pain, onChange, num, total }: { pain: readonly Joint[]; onChange: (v: Joint[]) => void; num: number; total: number }) {
  useThemeMode();
  const toggle = (j: Joint) => onChange(JOINTS.filter((x) => (x === j ? !pain.includes(j) : pain.includes(x))));
  return (
    <View>
      <StepHead num={num} total={total} q="아픈 곳이 있나요?" desc="없으면 그대로 넘어가세요. 있으면 그곳에 부담이 큰 종목을 피해서 짜요." />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
        {JOINTS.map((j) => {
          const on = pain.includes(j);
          return (
            <PressableScale haptic="select" key={j} style={[o.chip, { flexBasis: '22%', flexGrow: 1, paddingHorizontal: 2, alignItems: 'center', minHeight: 44 }, on && o.chipOn]}
              onPress={() => toggle(j)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={jointName(j)}>
              <Text noTr style={[o.chipTxt, on && o.chipOnTxt]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} maxFontSizeMultiplier={1.3}>{jointName(j)}</Text>
            </PressableScale>
          );
        })}
      </View>
      {pain.length ? <Text style={[o.desc, { marginTop: 10, marginBottom: 0 }]}>끌 때까지 계속 피해요. 하다가 아프면 멈추고, 오래가면 진료부터 받으세요.</Text> : null}
    </View>
  );
}

const FOCUS: { k: FocusPart; label: string }[] = [
  { k: 'chest', label: '가슴' }, { k: 'back', label: '등' }, { k: 'shoulders', label: '어깨' },
  { k: 'arms', label: '팔' }, { k: 'abs', label: '복근 · 뱃살' }, { k: 'legs', label: '하체 · 엉덩이' },
];

export function StepFocus({ p, update, num, total }: { p: UserProfile; update: Update; num: number; total: number }) {
  useThemeMode();
  const on = new Set(p.focus ?? []);
  const toggle = (k: FocusPart) => {
    const next = new Set(on);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    update('focus', [...next]);
  };
  return (
    <View>
      <StepHead num={num} total={total} q={'특히 신경 쓰이는\n부위가 있나요?'} desc="선택 사항이에요. 루틴에 그 부위 보조 종목을 하나씩 더해요." />
      <View style={o.chipRow}>
        {FOCUS.map((f) => (
          <PressableScale haptic="select" key={f.k} style={[o.chip, on.has(f.k) && o.chipOn]} onPress={() => toggle(f.k)}
            accessibilityRole="checkbox" accessibilityState={{ checked: on.has(f.k) }}>
            <Text style={[o.chipTxt, on.has(f.k) && o.chipOnTxt]}>{f.label}</Text>
          </PressableScale>
        ))}
      </View>
    </View>
  );
}
