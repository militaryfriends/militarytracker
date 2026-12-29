/**
 * 다음 몸 — 진행 중 프로젝트가 끝났을 때의 몸에서 다시 계산한 "그다음 목표 몸" (2026-11-27 대표 결정).
 * 프로젝트가 끝나는 날이 구독이 끝나는 날이 되지 않게, 끝나기 전부터 다음 변신을 3D 로 보여준다.
 *  · 감량 프로젝트 → 다음은 증량 카드 중 맞는 것(대개 린매스업)
 *  · 증량 프로젝트 → 끝난 몸 기준 추천 카드
 * 숫자는 엔진(buildCards)이 끝난 몸을 시작점으로 다시 낸 값 — 지어낸 값이 없다.
 * 다음 몸으로 넘어갈 때(ready — 기간 끝 · 마지막 달 · 목표 몸 도착 뒤 남은 고정 구간 없음, progress.ts nextReady)가 되면
 * "다음 몸 시작하기" 버튼이 나온다(지금 몸으로 다시 계산 → 카드 4장).
 * 목표 몸에 닿았으면(from) 계획한 끝 몸이 아니라 실제 지금 몸에서 계산한다 — 목표보다 더 간 사람도 자기 몸에서 이어진다(12/23 실사용 검수).
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../../theme';
import { PressableScale } from '../../ui';
import { nffmiOf, toCell } from '../../utils/bodyComp';
import { buildCards, STRATEGY, type CardProject } from '../../utils/projection';
import type { BodyProject } from '../../types';
import { AvatarView } from './AvatarView';
import { coordOf } from './avatar3d/morph';
import { kg, pct0 } from './format';
import { arrivedTag } from '../../services/onceNote';
import { useKeepBody } from '../../stores/keepBody';
import { t } from '../../i18n';

/** 다음 몸을 계산할 시작 몸 — 없으면 프로젝트의 계획한 끝 몸 */
export interface NextFrom {
  weightKg: number;
  bfPct: number;
}

/** 다음 몸으로 가는 길 — 지금 몸으로 다시 계산(저장된 값으로 채운 입력 → 지금 내 몸 → 목표 몸 4가지) */
export const NEXT_BODY_ROUTE = '/project/new?restart=1';

export function nextCardOf(project: BodyProject, from?: NextFrom | null): CardProject | null {
  const i = project.input;
  const w = from?.weightKg ?? project.end.weightKg;
  const bf = from?.bfPct ?? project.end.bfPct;
  if (!(w > 0) || !(bf > 0)) return null;
  const fm = (w * bf) / 100;
  const ffm = w - fm;
  const start = { bfPct: bf, fmKg: fm, ffmKg: ffm, nffmi: nffmiOf(ffm, i.heightCm), src: project.baseline.src, accuracy: project.baseline.accuracy };
  const cards = buildCards({ sex: i.sex, age: i.age, heightCm: i.heightCm, level: i.level, days: i.days, start, waistCm: undefined });
  const wasCut = project.strategy ? STRATEGY[project.strategy].phase === 'cut' : project.phases.some((p) => p.phase === 'cut');
  // 감량을 끝낸 몸은 근육을 채울 차례 — 증량 카드 중 지금 몸에 맞는 것, 둘 다 맞으면 추천을 따른다.
  // 단 '다음 몸'은 눈에 보이게 달라야 의미가 있다 — 끝 몸의 칸이 지금과 같으면(예: 상급 여성 린매스업 12개월 +0.8kg) 칸이 바뀌는 카드를 먼저(11/27 밤 점검)
  const startCell = toCell(i.sex, bf, start.nffmi);
  const visible = (c: CardProject) => c.end.cell !== startCell;
  const recFirst = (xs: CardProject[]) => xs.find((c) => c.recommended) ?? xs[0];
  const ok = cards.filter((c) => c.fit.ok);
  const gainOk = ok.filter((c) => STRATEGY[c.strategy].phase === 'gain');
  const order = wasCut
    ? [gainOk.filter(visible), ok.filter(visible), gainOk, ok]
    : [ok.filter(visible), ok];
  // 다음 화면(목표 몸 4가지)이 추천하는 카드와 같게 : 여기서는 벌크업, 누르면 린매스업을 추천해 말이 바뀌었다(12/29).
  // 숫자로도 거의 안 변하는 추천(2kg 미만)일 때만 위의 '눈에 보이게 달라지는 카드'로 간다
  const rec = ok.find((c) => c.recommended && Math.abs(c.end.weightKg - w) >= 2);
  if (rec && (!wasCut || STRATEGY[rec.strategy].phase === 'gain')) return rec;
  for (const xs of order) if (xs.length) return recFirst(xs);
  return cards.find((c) => c.recommended) ?? null;
}

interface Props {
  project: BodyProject;
  width: number;
  /** 다음 몸으로 넘어갈 때다(progress.ts nextReady) — 버튼이 나온다 */
  ready: boolean;
  /** 목표 몸에 닿았다 — 남은 고정 구간 안내로 바뀐다 */
  reached?: boolean;
  /** 실제 지금 몸 — 주면 여기서 다음 몸을 계산한다(목표 몸에 닿은 뒤) */
  from?: NextFrom | null;
  /** 버튼 없이 그림 · 숫자만(체크인 화면은 아래에 큰 버튼을 따로 둔다) */
  bare?: boolean;
  /** 목표 몸에 못 닿고 기간이 끝났다 — 계획한 끝 몸(52.5kg)에서 출발하는 '다음 몸'을 보이면 지금 몸(56.6kg)과 어긋난다(12/24 검수) */
  short?: boolean;
}

export function NextBody({ project, width, ready, reached, from, bare, short }: Props) {
  useThemeMode();
  const router = useRouter();
  const fromKg = from?.weightKg;
  const fromBf = from?.bfPct;
  const next = useMemo(
    () => nextCardOf(project, fromKg && fromBf ? { weightKg: fromKg, bfPct: fromBf } : null),
    [project, fromKg, fromBf],
  );
  // 더 바꾸지 않기로 한 사람에게는 '다음 몸'을 권하지 않는다(12/29)
  const keeping = useKeepBody(reached ? arrivedTag(project) : null);
  if (keeping && ready && !bare) {
    return (
      <View style={[s.box, s.shortBox]}>
        <Text style={s.kicker}>이 몸 유지하기</Text>
        <Text style={s.title}>지금 몸을 지키는 중이에요</Text>
        <PressableScale style={s.keep} onPress={() => router.push('/project/keep')} accessibilityRole="button"><Text style={s.keepTxt}>계획 보기</Text></PressableScale>
      </View>
    );
  }
  if (short) {
    return (
      <View style={[s.box, s.shortBox]}>
        <Text style={s.kicker}>프로젝트 기간 끝</Text>
        <Text style={s.note}>지금 몸을 다시 확인하고, 갈 수 있는 목표 몸 4가지를 새로 계산해요.</Text>
        <PressableScale style={s.cta} onPress={() => router.push(NEXT_BODY_ROUTE)} accessibilityRole="button" accessibilityLabel={t('지금 몸으로 다시 계산하기')}>
          <Text style={s.ctaTxt}>지금 몸으로 다시 계산하기</Text>
        </PressableScale>
      </View>
    );
  }
  if (!next) return null;
  const sex = project.input.sex;
  const startKg = fromKg ?? project.end.weightKg;
  const avW = Math.min(120, Math.round(width * 0.32));
  // 좁은 폰에서는 한 줄에 안 들어간다 — '57.1kg ·' 처럼 점이 줄 끝에 매달리지 않게 두 줄로 나눈다
  const line = t('{kg}kg → {kg2}kg · 체지방 {pct0}%', { kg: kg(startKg), kg2: kg(next.end.weightKg), pct0: pct0(next.end.bfPct) });
  return (
    <View style={[s.box, bare && s.bare]} accessibilityLabel={t('다음 몸. 지금 프로젝트가 끝나면 {name} {months}개월, 예상 {kg}kg', { name: next.name, months: next.months, kg: kg(next.end.weightKg) })}>
      <View style={{ width: avW }}>
        <AvatarView sex={sex} cell={next.end.cell} coord={coordOf(sex, next.end.bfPct, next.end.nffmi)} own bfPct={next.end.bfPct}
          width={avW} badge="다음" label={t('다음 몸, {kg}kg, 체지방 {pct0}%', { kg: kg(next.end.weightKg), pct0: pct0(next.end.bfPct) })} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.kicker, ready && s.kickerOn]}>{ready ? '이제 다음 몸으로' : reached ? '고정 구간이 끝나면' : '이 프로젝트가 끝나면'}</Text>
        <Text style={s.title} numberOfLines={2}>{t('{name} · {months}개월', { name: next.name, months: next.months })}</Text>
        <Text style={s.sub}>{width < 290 ? line.replace(' · ', '\n') : line}</Text>
        {next.how ? <Text style={s.how} numberOfLines={3}>{next.how}</Text> : null}
        {bare ? null : ready ? (
          <>
          <PressableScale style={s.cta} onPress={() => router.push(NEXT_BODY_ROUTE)} accessibilityRole="button" accessibilityLabel={t('다음 몸 시작하기')}>
            <Text style={s.ctaTxt}>다음 몸 시작하기</Text>
          </PressableScale>
          {reached ? <PressableScale style={s.keep} onPress={() => router.push('/project/keep')} accessibilityRole="button"><Text style={s.keepTxt}>이 몸 유지하기</Text></PressableScale> : null}
          </>
        ) : (
          <Text style={s.note}>{reached ? '남은 기간은 지금 몸을 지키고, 그 뒤 지금 몸으로 다시 계산해서 이어 가요.' : '마지막 달에 지금 몸으로 다시 계산해서 이어 갈 수 있어요.'}</Text>
        )}
      </View>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  box: {
    flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 14, padding: 12,
    borderRadius: 16, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line,
  },
  bare: { marginTop: 12, padding: 0, backgroundColor: 'transparent', borderWidth: 0 },
  shortBox: { flexDirection: 'column', alignItems: 'stretch', gap: 0 },
  // 빨강은 넘어갈 때('이제 다음 몸으로')만 — 몇 달 뒤 일을 알리는 줄까지 빨강이면 화면의 강조가 흩어진다(12/24 빼기 점검)
  kicker: { fontSize: 11.5, color: colors.mid, fontWeight: '700' },
  kickerOn: { color: colors.redText },
  title: { fontSize: 15, fontWeight: '800', color: colors.ink, marginTop: 3 },
  sub: { fontSize: 12.5, color: colors.mid, marginTop: 3, fontWeight: '600' },
  how: { fontSize: 11, color: colors.muted, marginTop: 2 },
  note: { fontSize: 11.5, color: colors.muted, marginTop: 8, lineHeight: 16 },
  // 누르는 자리는 44 이상(예전 33 — 손가락으로 누르기 작았다)
  cta: { marginTop: 10, alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', backgroundColor: colors.red, borderRadius: 999, paddingHorizontal: 18 },
  keep: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  keepTxt: { fontSize: 13.5, fontWeight: '700', color: colors.ink, textDecorationLine: 'underline' },
  ctaTxt: { fontSize: 13.5, fontWeight: '800', color: colors.onRed },
}));
