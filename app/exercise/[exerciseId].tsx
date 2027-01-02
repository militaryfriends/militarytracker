import { View, StyleSheet, useWindowDimensions } from 'react-native';
import { Text } from '../../src/components/Text';
import { restFor } from '../../src/utils/restPref';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { colors, themed, useThemeMode } from '../../src/theme';
import { Screen, TopBar, Body, SectionLabel, EmptyState, Notice, useSafeBack } from '../../src/components/ui';
import ExerciseMedia from '../../src/components/ExerciseMedia';
import { exById, exByPart, isOneSide, ofPart, EQUIP_LABEL, LEVEL_LABEL, PART_LABEL, PART_ORDER, PPL_LABEL } from '../../src/data/exercises';
import { formByExId } from '../../src/data/formCheck';
import { GRIP_NOTE } from '../../src/data/gripNote';
import { mediaRank } from '../../src/data/mediaAlias';
import { AddToPlan } from '../../src/components/AddToPlan';
import { InMyPlan, NoGearLine } from '../../src/components/InMyPlan';
import { ExRow } from '../../src/components/ExRow';
import { useExerciseList, useMediaItems, useMediaKind } from '../../src/stores/mediaStore';
import { rirFor, RISK_NOTE, romNote } from '../../src/data/coaching';
import { useAppStore, useRestPrefs } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { prescription, repsText } from '../../src/utils/prescription';
import { repTarget } from '../../src/utils/progression';
import { lastRecordOf, personalBest, e1rm, fmtBest, isTimed } from '../../src/utils/stats';
import { PressableScale, PRESS_SCALE, TYPE, FONT, splitNum } from '../../src/ui';
import { useScreenSize } from '../../src/ui/screenSize';
import { heroWidth } from '../../src/utils/screenFit';
import { t, tr } from '../../src/i18n';

export default function ExerciseDetailScreen() {
  useThemeMode();
  const { exerciseId } = useLocalSearchParams<{ exerciseId: string }>();
  const router = useRouter();
  const goBack = useSafeBack();
  const logs = useAppStore((s) => s.logs);
  const profileLv = useAppStore((s) => s.profile?.level);
  // 운동 화면 휴식 타이머가 실제로 시작하는 값 — 내가 ±15초로 맞춰 둔 값이 있으면 그 값(12/24)
  const restPrefs = useRestPrefs();
  const stats = useAuthStore((s) => s.user?.stats);
  // 영상도 사진도 없는 종목(words) — 큰 그림 칸 대신 낮은 칸에 어디에 힘이 들어가는지를 크게, 하는 법을 먼저(12/26)
  const words = useMediaKind(String(exerciseId)) === 'none';
  const all = useExerciseList();
  const media = useMediaItems();
  // 넓은 화면(폴드 펼침 · 태블릿)에서는 정사각 영상이 첫 화면을 다 차지해 세트 · 횟수가 안 보였다(12/24)
  // — 넓은 화면에서만 화면 높이의 반까지, 가운데에. 보통 폰(키 작은 폰 포함)은 그대로 폭을 꽉 채운다(screenFit.ts)
  const win = useScreenSize();
  const heroW = heroWidth(win.width, win.height);

  const e = exById(String(exerciseId));
  if (!e) {
    return (
      <Screen>
        <TopBar title="종목" onBack={goBack} />
        <EmptyState text="종목을 찾을 수 없습니다." />
      </Screen>
    );
  }

  const form = formByExId(e.id);
  const last = lastRecordOf(logs, e.id);
  const pb = personalBest(logs, e.id, stats);
  // 전완 · 전신은 영상 있는 종목이 거의 없다 — 그림 있는 것 셋까지, 나머지는 글 줄로
  const usual = PART_ORDER.includes(e.part);
  const same = usual ? exByPart(e.part).filter((x) => x.id !== e.id) : ofPart(all, e.part).filter((x) => x.id !== e.id);
  const related = same.filter((x) => usual || mediaRank(media, x.id) < 2).slice(0, usual ? 6 : 3);
  const relatedRows = usual ? [] : same.filter((x) => mediaRank(media, x.id) === 2).slice(0, 5);
  // 세트 · 반복 · 여유 횟수는 플랜 · 세션과 같은 처방(레벨 반영)
  const rx = prescription(e, (profileLv ?? 2) as 1 | 2 | 3);
  // 설명 글의 남길 횟수도 같은 처방에서 — 위 줄은 '3회 여유'인데 설명은 '2회 정도 남기세요'이던 것(12/24)
  const rir = rirFor(e, rx.rir);
  const risk = RISK_NOTE[e.id];

  return (
    <Screen>
      <TopBar title={e.n} meta={PART_LABEL[e.part]} onBack={goBack} />
      <Body style={{ paddingHorizontal: 0 }}>
        <ExerciseMedia
          exId={e.id}
          autoPlay
          rounded={0}
          dim={0.2}
          badge={undefined}
          style={words ? s.band : heroW < win.width ? [s.hero, { width: heroW, alignSelf: 'center' }] : s.hero}
        />

        <View style={s.pad}>
          <View style={s.tagRow}>
            {PPL_LABEL[e.ppl] === PART_LABEL[e.part] ? null : <View style={s.tagDark}><Text style={s.tagDarkTxt}>{PPL_LABEL[e.ppl]}</Text></View>}
            {e.eq.map((q) => (
              <View key={q} style={s.tag}><Text style={s.tagTxt}>{EQUIP_LABEL[q]}</Text></View>
            ))}
            <View style={s.tag}><Text style={s.tagTxt}>{LEVEL_LABEL[e.lv]}</Text></View>
            <View style={s.tag}><Text style={s.tagTxt}>{e.pl.includes('home') ? '홈트 가능' : '헬스장'}</Text></View>
          </View>

          {/* 영상도 사진도 없는 종목은 위 칸이 이미 크게 말한다 */}
          {/* 그립만 다른 종목은 부위 이름 대신 어디에 힘이 더 가는지 한 줄(같은 말을 두 번 하지 않게) */}
          {GRIP_NOTE[e.id] ? <Text style={s.gripNote}>{GRIP_NOTE[e.id]}</Text> : words ? null : <Text style={s.target}>{e.g}</Text>}

          <View style={s.specRow}>
            {/* 레벨을 고른 적 없는 사람(가입 없이 둘러보기)에게 '내 레벨'이라고 하지 않는다(12/24) */}
            <Spec value={`${rx.sets}`} unit="세트" label={profileLv ? '내 레벨 세트' : '권장 세트'} />
            <Spec value={repsText(rx.reps)} unit="" label={isTimed(e.id) ? (isOneSide(e.id) ? '한쪽 시간' : '세트당 시간') : isOneSide(e.id) ? '한쪽 반복 수' : '반복 수'} />
            <Spec value={`${restFor(restPrefs, e.id, rx.rest)}`} unit="초" label="세트간 휴식" />
          </View>
          <InMyPlan exId={e.id} />
          <AddToPlan key={e.id} exId={e.id} />
          <NoGearLine key={`g-${e.id}`} exId={e.id} />

          {/* 강도 — 실패까지 남길 반복 수 */}
          <View style={s.rirBox}>
            <View style={s.rirHead}>
              <Text style={s.rirLabel}>강도</Text>
              <Text style={s.rirRange}>{e.part === 'warm' ? t('편안한 범위까지') : rir.form || repTarget(rx.reps)?.timed ? t('자세가 무너지기 전까지') : t('{rir}번 더 할 힘 남기기', { rir: rx.rir })}</Text>
            </View>
            <Text style={s.rirNote}>{rir.note}</Text>
          </View>

          {/* 주의가 필요한 종목만 표시 */}
          {risk ? (
            <View style={s.riskBox}>
              <Text style={s.riskTitle}>주의</Text>
              <Text style={s.riskTxt}>{risk}</Text>
            </View>
          ) : null}

          {/* 내 기록 — 개인 기록과 지난 기록을 한 칸에(초록 상자 + 회색 상자 두 개였다, 12/26) */}
          {pb || last ? (
            <View style={s.recBox}>
              {pb ? (
                <View style={s.recRow}>
                  <Text style={s.recK}>개인 기록</Text>
                  <Text style={s.recV} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {fmtBest(e.id, pb)}
                    {pb.w > 0 && !isTimed(e.id) ? <Text style={s.recSub}>{'  '}{t('·  추정 1RM {e1rm}kg', { e1rm: Math.round(e1rm(pb.w, pb.r)) })}</Text> : null}
                  </Text>
                </View>
              ) : null}
              {last ? (
                <View style={[s.recRow, pb ? s.recRowLine : null]}>
                  <Text style={s.recK}>지난 기록</Text>
                  <Text style={s.recV} numberOfLines={1}>
                    {t('{sets}세트', { sets: last.sets })}
                    {last.volume > 0 ? <Text style={s.recSub}>{'  '}{t('총 {n}kg', { n: last.volume.toLocaleString('ko-KR') })}</Text> : null}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {form ? (
            <>
              {/* 영상이 없으면 하는 법이 먼저다 */}
              {words ? <Points title="올바른 수행" list={form.c} mode="c" /> : null}
              <Points title="자주 하는 실수" list={form.w} mode="w" />
              {words ? null : <Points title="올바른 수행" list={form.c} mode="c" />}
            </>
          ) : null}

          {romNote(e) ? (
            <>
              <SectionLabel>수행 원칙</SectionLabel>
              <Text style={s.emptyForm}>{romNote(e)}</Text>
            </>
          ) : null}

          {related.length + relatedRows.length > 0 && (
            <>
              <SectionLabel>같은 부위 다른 종목</SectionLabel>
              <View style={s.relGrid}>
                {related.map((r) => (
                  <PressableScale scaleTo={PRESS_SCALE.card}
                    key={r.id}
                    style={s.relCard}
                    // push 를 반복하면 스택이 무한히 쌓인다 — 같은 화면은 교체한다
                    onPress={() => router.replace(`/exercise/${r.id}`)}
                    accessibilityRole="button"
                    accessibilityLabel={tr(r.n)}
                  >
                    <ExerciseMedia exId={r.id} rounded={12} style={s.relThumb} dim={0.35} prefetch />
                    <Text style={s.relName} numberOfLines={2}>{r.n}</Text>
                  </PressableScale>
                ))}
              </View>
              {relatedRows.length ? (
                <View style={related.length ? s.relRows : null}>
                  {relatedRows.map((r) => <ExRow key={r.id} ex={r} part={false} onPress={(id) => router.replace(`/exercise/${id}`)} />)}
                </View>
              ) : null}
            </>
          )}

          <Notice>통증이 발생하면 즉시 중단하고 전문가와 상담하세요.</Notice>
        </View>
      </Body>
    </Screen>
  );
}

function Spec({ value, unit, label }: { value: string; unit: string; label: string }) {
  useThemeMode();
  // 좁은 폰(320 · 344)에서 '12-15회' · '30-60초'의 끝 글자만 다음 줄로 떨어졌다(12/24) — 칸 안 여백을 줄이고 한 줄로, 안 들어가면 글자를 줄인다
  const { width } = useWindowDimensions();
  // '6-10회' 의 '회' 처럼 값에 붙어 온 단위는 숫자에서 떼어 작게 쓴다(숫자 글꼴에는 한글이 없어 같은 크기로 두면 굵기가 어긋난다)
  const [, main, post] = splitNum(value);
  const tail = post + unit;
  return (
    <View style={[s.spec, width < 350 && s.specTight]}>
      <Text style={s.specVal} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {main}
        <Text style={s.specUnit}>{tail}</Text>
      </Text>
      <Text style={s.specLabel}>{label}</Text>
    </View>
  );
}

function Points({ title, list, mode }: { title: string; list: readonly string[]; mode: 'w' | 'c' }) {
  return (
    <>
      <SectionLabel>{title}</SectionLabel>
      {list.map((x, i) => <Point key={i} text={x} mode={mode} />)}
    </>
  );
}

function Point({ text, mode }: { text: string; mode: 'w' | 'c' }) {
  useThemeMode();
  return (
    <View style={s.pointRow}>
      <View style={[s.pointIcon, mode === 'w' ? s.pIconW : s.pIconC]}>
        <Ionicons name={mode === 'w' ? 'close' : 'checkmark'} size={12} color={colors.mid} />
      </View>
      <Text style={s.pointTxt}>{text}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  hero: { width: '100%', aspectRatio: 1 },
  // 영상도 사진도 없는 종목 — 정사각형 빈 칸 대신 낮은 칸
  band: { width: '100%', height: 132 },
  pad: { paddingHorizontal: 16, paddingTop: 16 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { backgroundColor: colors.panel3, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 4 },
  tagTxt: { fontSize: 10, color: colors.muted, fontWeight: '600' },
  tagDark: { backgroundColor: colors.ink, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 4 },
  tagDarkTxt: { fontSize: 10, color: colors.bg, fontWeight: '800' },
  target: { fontSize: 14, color: colors.mid, marginTop: 12 },
  gripNote: { fontSize: 14, color: colors.ink, lineHeight: 21, marginTop: 12 },

  specRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  spec: {
    flex: 1, backgroundColor: colors.panel2, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.tileLine,
  },
  specTight: { paddingHorizontal: 10 },
  specVal: { fontFamily: FONT.num, fontSize: 24, lineHeight: 26, color: colors.ink, fontVariant: ['tabular-nums'] },
  specUnit: { fontSize: 11, fontWeight: '600', color: colors.mid },
  specLabel: { fontSize: 10, color: colors.muted, marginTop: 4 },

  rirBox: {
    backgroundColor: colors.panel2, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.tileLine, marginTop: 10,
  },
  rirHead: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 6 },
  rirLabel: { ...TYPE.label, color: colors.muted },
  rirRange: { fontSize: 15, fontWeight: '800', color: colors.ink },
  rirNote: { fontSize: 12.5, color: colors.mid, lineHeight: 19 },

  riskBox: {
    backgroundColor: colors.wrongBg, borderRadius: 14, padding: 14,
    borderWidth: 1, borderColor: colors.wrongLine, marginTop: 10,
  },
  riskTitle: { fontSize: 12, fontWeight: '700', color: colors.wrong, marginBottom: 6 },
  riskTxt: { fontSize: 13, color: colors.ink, lineHeight: 20 },

  recBox: {
    backgroundColor: colors.panel2, borderRadius: 14, paddingHorizontal: 14,
    borderWidth: 1, borderColor: colors.tileLine, marginTop: 10,
  },
  recRow: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  recRowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  recK: { ...TYPE.label, color: colors.muted, flexShrink: 0 },
  recV: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: colors.ink, textAlign: 'right', fontVariant: ['tabular-nums'] },
  recSub: { fontSize: 12, fontWeight: '500', color: colors.mid },

  pointRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 12 },
  pointIcon: {
    width: 22, height: 22, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1,
  },
  // 실수 · 올바른 수행 표시는 회색 한 톤(검수 3 — 빨강 · 초록 원을 뺐다). 모양(✕ · ✓)으로만 구분
  pIconW: { backgroundColor: colors.panel3 },
  pIconC: { backgroundColor: colors.panel3 },
  pointIconTxt: { fontSize: 11, fontWeight: '700' },
  pTxtW: { color: colors.mid },
  pTxtC: { color: colors.mid },
  // flex: 1(기준 0)은 웹에서 줄 높이를 낮게 잡아 셋째 줄이 잘렸다(검수 2) — 남는 폭만 채우고 높이는 글이 정한다
  pointTxt: { fontSize: 14, color: colors.ink, lineHeight: 21, flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: 0 },
  emptyForm: { fontSize: 13, color: colors.muted, lineHeight: 21, marginBottom: 10 },

  relGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  relRows: { marginTop: 14 },
  relCard: { width: '31%' },
  relThumb: { width: '100%', aspectRatio: 1, marginBottom: 6 },
  relName: { fontSize: 11, color: colors.mid, lineHeight: 15 },
}));
