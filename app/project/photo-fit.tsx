/**
 * 사진으로 내 몸 맞추기 — 정면 · 옆 사진 두 장으로 3D 몸의 체형 축(배 · 하체 · 골반)을 대신 맞춘다.
 * **웹에서 모두에게 연다**(2026-12-04 밤 결정 — 스토어 출시 전이라 먼저 열고 써 보며 다듬는다). 앱(iOS · Android)은 사진 모듈이 든 다음 빌드부터.
 * 실제 사람 사진으로 정확도를 잰 적이 없다 — 화면에 '시험 중'이라고 적고, 결과는 사용자가 겹쳐 보고 확인한 뒤에만 저장한다.
 *
 *  · 사진은 이 브라우저 안에서만 처리한다 — 올리지 않고, 저장하지 않는다(src/services/photoFit/index.web.ts).
 *  · 바꾸는 것은 그림(profile.bodyShape)뿐이다. 체지방 · 칼로리 · 기간은 엔진이 정한 그대로다.
 *  · 허리둘레는 "약 N cm" 로 보여 주기만 한다. 사용자가 '다시 계산하기'를 눌러 내 몸 다시 계산의 허리 칸에서
 *    확인(고칠 수 있다)하고 넘어가야 숫자가 바뀐다.
 *  · 어깨 · 근육이 붙은 곳은 사진으로 풀지 않는다 — 저장값 그대로 두고, 막대로 직접 맞춘다.
 * 풀이: src/utils/photoFit (합성 검증 scripts/body-fit-eval/run.ts).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale } from '../../src/ui';
import { Screen, TopBar, PrimaryBtn, GhostBtn, EmptyState, useSafeBack } from '../../src/components/ui';
import { useAppStore } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { useOnboardDraft, DEFAULT_PROFILE } from '../../src/stores/onboardDraft';
import { saveProfile } from '../../src/services/authService';
import { withTimeout } from '../../src/services/workoutService';
import { showAlert } from '../../src/utils/alert';
import { AvatarView } from '../../src/components/body/AvatarView';
import { shapeAt } from '../../src/components/body/avatar3d/morph';
import { useNowBody } from '../../src/components/body/nowBody';
import { SHAPE_GROUPS, fullShape, shapeName } from '../../src/components/body/shapeAxes';
import { photoFit, type PhotoKind, type Segmented } from '../../src/services/photoFit';
import { runPhotoFit, type PhotoFitResult } from '../../src/utils/photoFit/run';
import { posed } from '../../src/utils/photoFit/mesh';
import { morphOf } from '../../src/utils/photoFit/solve';
import { modelMaskLike } from '../../src/utils/photoFit/raster';
import { checkFront } from '../../src/utils/photoFit/features';
import { HINT_TEXT } from '../../src/utils/photoFit/pose';
import { looksFront } from '../../src/utils/photoFit/run';
import type { UserProfile } from '../../src/types';
import { useScreenSize } from '../../src/ui/screenSize';

interface Slot { busy: boolean; seg: Segmented | null; shown: string; error: string | null }
const EMPTY: Slot = { busy: false, seg: null, shown: '', error: null };

const SLOTS: readonly { kind: PhotoKind; title: string; pose: string }[] = [
  { kind: 'front', title: '정면', pose: '팔은 몸에서 떼고\n다리는 어깨너비로' },
  { kind: 'side', title: '옆', pose: '두 팔은 앞으로 나란히\n발은 모으고' },
];

const HOW = [
  '몸에 붙는 옷을 입어 주세요. 헐렁한 옷은 그만큼 몸이 크게 나옵니다.',
  '머리부터 발끝까지 다 나오게, 2~3m 떨어져서 허리 높이에 세운 카메라로 찍어요.',
  '밝은 곳에서, 옷 색과 다른 단색 벽 앞이 가장 잘 됩니다.',
];

const QUALITY: Record<PhotoFitResult['quality'], { title: string; sub: string }> = {
  good: { title: '사진과 잘 맞았어요', sub: '빨간 선(저장될 3D 몸)이 흰 선(사진에서 읽은 몸)과 겹치는지 확인해 주세요. 팔은 견주지 않아요.' },
  fair: { title: '대체로 맞았어요', sub: '윤곽이 조금 어긋나요. 저장한 뒤 막대로 다듬을 수 있어요.' },
  poor: { title: '잘 맞지 않았어요', sub: '옷이 헐렁하거나 자세가 안내와 다르면 이렇게 나와요. 다시 찍는 걸 권해요.' },
};

/** 화면이 한 번 그려질 틈을 준다 — 풀이가 2~3초 화면을 붙잡기 전에 '맞추는 중'이 보이게 */
const paint = () => new Promise<void>((ok) => setTimeout(ok, 40));

export default function PhotoFitScreen() {
  useThemeMode();
  const router = useRouter();
  const back = useSafeBack('/project/fit');
  const insets = useSafeAreaInsets();
  const { width } = useScreenSize();
  const user = useAuthStore((st) => st.user);
  const patchUser = useAuthStore((st) => st.patchUser);
  const profile = useAppStore((st) => st.profile);
  const setProfile = useAppStore((st) => st.setProfile);
  const now = useNowBody();
  const [slots, setSlots] = useState<Record<PhotoKind, Slot>>({ front: EMPTY, side: EMPTY });
  const [fitting, setFitting] = useState(false);
  const [fitError, setFitError] = useState<string | null>(null);
  const [result, setResult] = useState<PhotoFitResult | null>(null);
  const [saving, setSaving] = useState(false);
  // 만든 그림 주소는 화면을 떠날 때 전부 버린다
  const urls = useRef(new Set<string>());
  const keep = (u: string) => { if (u) urls.current.add(u); return u; };
  const drop = (u: string | undefined) => { if (u && urls.current.delete(u)) photoFit.release(u); };
  useEffect(() => {
    const all = urls.current;
    return () => { all.forEach((u) => photoFit.release(u)); all.clear(); };
  }, []);
  // 사진마다의 순번 — 늦게 끝난 예전 사진이 새 사진을 덮지 않게
  const turn = useRef<Record<PhotoKind, number>>({ front: 0, side: 0 });

  const preview = useMemo(
    () => (now && result ? shapeAt(now.sex, result.shape, now.coord, now.bfPct) ?? {} : undefined),
    [now, result],
  );

  if (!photoFit.available) {
    return (
      <Screen>
        <TopBar title="사진으로 내 몸 맞추기" onBack={back} />
        <EmptyState text={'아직 준비 중이에요.\n지금은 막대로 직접 맞출 수 있어요.'} cta="막대로 맞추기" onCta={() => router.replace('/project/fit')} />
      </Screen>
    );
  }
  if (!now || !profile) {
    return (
      <Screen>
        <TopBar title="사진으로 내 몸 맞추기" onBack={back} />
        <EmptyState text={'먼저 내 몸을 계산해 주세요.\n키 · 체중을 넣으면 3D 몸이 만들어져요.'} />
      </Screen>
    );
  }
  const heightCm = Number(profile.height);

  async function choose(kind: PhotoKind) {
    if (fitting) return;
    const photo = await photoFit.pickPhoto();
    if (!photo) return;
    const my = ++turn.current[kind];
    setResult(null);
    setFitError(null);
    setSlots((p) => { drop(p[kind].seg?.cropUrl); drop(p[kind].shown); return { ...p, [kind]: { ...EMPTY, busy: true } }; });
    try {
      const seg = await photoFit.segment(photo, kind);
      keep(seg.cropUrl);
      // 윤곽이 쓸 만한지 바로 본다 — 두 장을 다 고른 뒤에야 알려 주지 않게
      try {
        if (kind === 'front') checkFront(seg.mask);
        else if (looksFront(seg.mask)) throw new Error('옆 사진 자리에 정면 사진이 들어간 것 같아요. 몸을 옆으로 돌려 찍은 사진을 넣어 주세요.');
      } catch (e) {
        drop(seg.cropUrl);
        throw e;
      }
      const shown = keep(await photoFit.overlay(seg));
      if (turn.current[kind] !== my) { drop(seg.cropUrl); drop(shown); return; }
      setSlots((p) => ({ ...p, [kind]: { busy: false, seg, shown, error: null } }));
    } catch (e) {
      if (turn.current[kind] !== my) return;
      const msg = e instanceof Error && /[가-힣]/.test(e.message) ? e.message : '사진을 읽지 못했어요. 연결을 확인하고 다시 해 주세요.';
      setSlots((p) => ({ ...p, [kind]: { ...EMPTY, error: msg } }));
    }
  }

  async function run() {
    const front = slots.front.seg, side = slots.side.seg;
    if (!front || !side || !now || !profile) return;
    setFitting(true);
    setFitError(null);
    try {
      const mesh = await photoFit.loadMesh(now.sex);
      await paint();
      const r = runPhotoFit(mesh, {
        sex: now.sex, coord: now.coord, bfPct: now.bfPct, heightCm, front: front.mask, side: side.mask, stored: profile.bodyShape,
        clothFront: front.cloth, clothSide: side.cloth,
      });
      // 저장될 3D 몸(엔진 좌표 + 맞춘 축)의 윤곽을 사진 위에
      const extra = { shoulder: r.shape.shoulder, musBias: r.shape.musBias };
      const body = posed(mesh, morphOf(mesh, r.pinned, extra));
      const [f, sd] = await Promise.all([
        photoFit.overlay(front, modelMaskLike(mesh, body, 'front', { yaw: r.pinned.yawFront, dist: r.pinned.dist, height: r.pinned.camHeight }, front.mask)),
        photoFit.overlay(side, modelMaskLike(mesh, body, 'side', { yaw: r.pinned.yawSide, dist: r.pinned.dist, height: r.pinned.camHeight }, side.mask)),
      ]);
      keep(f); keep(sd);
      setSlots((p) => {
        drop(p.front.shown); drop(p.side.shown);
        return { front: { ...p.front, shown: f }, side: { ...p.side, shown: sd } };
      });
      setResult(r);
    } catch (e) {
      setFitError(e instanceof Error && /[가-힣]/.test(e.message) ? e.message : '맞추지 못했어요. 사진을 다시 골라 주세요.');
    } finally {
      setFitting(false);
    }
  }

  async function handleSave() {
    if (!user || !profile || !result) return;
    const next: UserProfile = { ...profile, bodyShape: fullShape(result.shape) };
    setSaving(true);
    try {
      await withTimeout(saveProfile(user.uid, next));
      setProfile(next);
      patchUser({ profile: next });
      back();
    } catch {
      showAlert('오류', '저장에 실패했습니다. 잠시 후 다시 시도해주세요.');
    } finally {
      setSaving(false);
    }
  }

  /** 허리 칸에 추정값을 넣어 '내 몸 다시 계산'으로 — 거기서 사용자가 보고(고치고) 넘어가야 숫자가 바뀐다 */
  function recalcWithWaist(cm: number) {
    if (!profile) return;
    useOnboardDraft.getState().reset({
      profile: { ...DEFAULT_PROFILE, ...profile, goal: profile.goal === 'habit' ? 'muscle' : profile.goal },
      waist: String(cm), pick: null, resume: 'body',
    });
    router.push('/project/new');
  }

  const ready = !!slots.front.seg && !!slots.side.seg;
  const tile = Math.floor((Math.min(width, 520) - 20 * 2 - 12) / 2);
  const waist = result && result.quality !== 'poor' ? Math.round(result.waistCm) : null;
  const waistSaved = profile.waistCm ?? null;
  const waistClose = waist !== null && waistSaved !== null && Math.abs(waist - waistSaved) <= 3;
  const changed = result ? JSON.stringify(fullShape(result.shape)) !== JSON.stringify(fullShape(profile.bodyShape)) : false;

  return (
    <Screen>
      <TopBar title="사진으로 내 몸 맞추기" onBack={back} />
      <ScrollView style={s.scroll} contentContainerStyle={s.inner} showsVerticalScrollIndicator={false}>
        <Text style={s.lead}>정면과 옆, 사진 두 장으로 3D 몸의 배 · 하체 · 골반을 맞춥니다. 사진은 이 기기 안에서만 쓰고, 올리거나 저장하지 않아요.</Text>
        <Text style={s.beta}>아직 시험 중인 기능이에요. 결과가 내 몸과 다르면 저장하지 말고 막대로 직접 맞춰 주세요. 처음 한 번은 사진을 읽는 도구(약 40MB)를 내려받아요 — 와이파이를 권해요.</Text>

        <View style={s.tiles}>
          {SLOTS.map(({ kind, title, pose }) => {
            const sl = slots[kind];
            return (
              <View key={kind} style={{ width: tile }}>
                <PressableScale style={[s.tile, { width: tile, height: tile }, sl.error && s.tileErr]} onPress={() => choose(kind)}
                  disabled={sl.busy || fitting} accessibilityRole="button"
                  accessibilityLabel={`${title} 사진 ${sl.seg ? '다시 고르기' : '고르기'}`}>
                  {sl.shown ? (
                    <Image source={{ uri: sl.shown }} style={{ width: tile, height: tile }} resizeMode="cover" accessibilityIgnoresInvertColors />
                  ) : sl.busy ? (
                    <View style={s.tileIn}><ActivityIndicator color={colors.mid} /><Text style={s.tileSub}>윤곽을 읽는 중</Text></View>
                  ) : (
                    <View style={s.tileIn}>
                      <Text style={s.tileTitle}>{title} 사진</Text>
                      <Text style={s.tileSub}>{pose}</Text>
                      <Text style={s.tilePick}>사진 고르기</Text>
                    </View>
                  )}
                </PressableScale>
                {sl.error ? <Text style={s.err} accessibilityLiveRegion="polite">{sl.error}</Text>
                  : sl.seg ? (
                    <>
                      <Text style={s.tileCap}>{title} · 눌러서 다시 고르기</Text>
                      {sl.seg.hint && HINT_TEXT[kind][sl.seg.hint] ? <Text style={s.tileHint}>{HINT_TEXT[kind][sl.seg.hint]}</Text> : null}
                    </>
                  ) : null}
              </View>
            );
          })}
        </View>

        {!result ? (
          <View style={s.how}>
            <Text style={s.howTitle} accessibilityRole="header">이렇게 찍어 주세요</Text>
            {HOW.map((t) => <Text key={t} style={s.howTxt}>{`· ${t}`}</Text>)}
          </View>
        ) : null}
        {fitError ? <Text style={[s.err, { marginTop: 14 }]} accessibilityLiveRegion="polite">{fitError}</Text> : null}

        {result && preview ? (
          <>
            <View style={s.verdict}>
              <Text style={s.verdictTitle} accessibilityRole="header">{QUALITY[result.quality].title}</Text>
              <Text style={s.verdictSub}>{QUALITY[result.quality].sub}</Text>
            </View>
            <View style={s.stage}>
              <AvatarView sex={now.sex} cell={now.cell} coord={now.coord} shape={preview} width={Math.min(190, Math.round(width * 0.46))} badge="지금" live
                label="사진에 맞춘 3D 몸 미리보기" />
              <Text style={s.hint}>좌우로 밀어 돌려 보세요</Text>
            </View>
            <View style={s.axes}>
              {SHAPE_GROUPS.filter((g) => g.key === 'belly' || g.key === 'lower' || g.key === 'pelvis').map((g) => (
                <View key={g.key} style={s.axis}>
                  <Text style={s.axisTitle}>{g.title}</Text>
                  <Text style={s.axisNow}>{shapeName(g, result.shape[g.key])}</Text>
                </View>
              ))}
            </View>
            {result.cloth === 'partial' ? (
              <Text style={s.note}>옷이 덮은 곳은 옷이 몸보다 크게 나와서 덜 반영했어요. 그 부분(보통 엉덩이 · 허벅지)은 저장한 뒤 막대로 맞춰 주세요.</Text>
            ) : result.cloth === 'full' ? (
              <Text style={s.note}>옷 위로 읽었어요. 옷이 헐렁하면 그만큼 몸이 크게 나옵니다. 몸에 붙는 옷이나 운동복 차림으로 찍으면 더 잘 맞아요.</Text>
            ) : null}
            {result.leanKept ? <Text style={s.note}>지금은 살이 적은 몸이라 배 · 하체는 그대로 두고 골반만 맞췄어요.</Text> : null}
            <Text style={s.note}>어깨와 근육이 붙은 곳은 사진으로 맞추지 않아요. 저장한 뒤 막대로 직접 맞출 수 있습니다.</Text>

            {waist !== null ? (
              <View style={s.waist}>
                <Text style={s.waistTitle}>사진으로 본 허리둘레 약 {waist}cm</Text>
                <Text style={s.waistSub}>
                  {waistClose
                    ? `넣어 둔 허리 ${waistSaved}cm 와 비슷해요.`
                    : waistSaved !== null
                      ? `넣어 둔 허리는 ${waistSaved}cm 예요. 사진에서 어림한 값이라 옷 두께만큼 크게 나올 수 있어요. 줄자로 다시 재 보는 걸 권해요.`
                      : result.cloth === 'full'
                        ? '옷 위로 어림한 값이라 옷이 헐렁하면 그만큼 크게 나와요. 줄자로 잰 값이 더 정확합니다. 허리둘레를 넣으면 체지방 · 칼로리를 다시 계산해요.'
                        : '사진에서 어림한 값이에요. 줄자로 잰 값이 더 정확합니다. 허리둘레를 넣으면 체지방 · 칼로리를 다시 계산해요.'}
                </Text>
                {!waistClose ? (
                  <GhostBtn label={`허리 ${waist}cm 로 다시 계산하기`} onPress={() => recalcWithWaist(waist)} style={{ marginTop: 10 }} />
                ) : null}
              </View>
            ) : null}
            <Text style={s.note}>여기서 저장하는 건 3D 몸의 모양뿐입니다. 체지방률 · 하루 칼로리 · 예상 기간은 바뀌지 않아요.</Text>
          </>
        ) : null}
      </ScrollView>
      <View style={[s.foot, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        {result ? (
          <PrimaryBtn label={changed ? '이 몸으로 저장' : '지금 몸과 같아요'} onPress={handleSave} loading={saving} disabled={!changed} />
        ) : (
          <PrimaryBtn label={fitting ? '맞추는 중' : ready ? '3D 몸에 맞추기' : '사진 두 장을 골라 주세요'} onPress={run} loading={fitting} disabled={!ready} />
        )}
      </View>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  scroll: { flex: 1 },
  inner: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28 },
  lead: { fontSize: 13.5, color: colors.mid, lineHeight: 20 },
  beta: { fontSize: 12, color: colors.muted, lineHeight: 18, marginTop: 6 },
  tiles: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  tile: {
    borderRadius: 14, overflow: 'hidden', backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2,
    alignItems: 'center', justifyContent: 'center',
  },
  tileErr: { borderColor: colors.red },
  tileIn: { alignItems: 'center', paddingHorizontal: 10, gap: 6 },
  tileTitle: { fontSize: 15, fontWeight: '800', color: colors.ink },
  tileSub: { fontSize: 12, color: colors.muted, lineHeight: 17, textAlign: 'center' },
  tilePick: { fontSize: 12.5, fontWeight: '700', color: colors.ink, marginTop: 6, textDecorationLine: 'underline' },
  tileCap: { fontSize: 11.5, color: colors.muted, marginTop: 6, textAlign: 'center' },
  tileHint: { fontSize: 11.5, color: colors.mid, lineHeight: 16, marginTop: 4 },
  err: { fontSize: 12, color: colors.red, lineHeight: 17, marginTop: 6 },
  how: { marginTop: 22 },
  howTitle: { fontSize: 14.5, fontWeight: '800', color: colors.ink, marginBottom: 6 },
  howTxt: { fontSize: 13, color: colors.mid, lineHeight: 20, marginTop: 2 },
  verdict: { marginTop: 22 },
  verdictTitle: { fontSize: 17, fontWeight: '800', color: colors.ink },
  verdictSub: { fontSize: 13, color: colors.mid, lineHeight: 19, marginTop: 4 },
  stage: { alignItems: 'center', marginTop: 14 },
  hint: { fontSize: 11.5, color: colors.muted, marginTop: 4 },
  axes: { flexDirection: 'row', marginTop: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.line, paddingVertical: 12 },
  axis: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
  axisTitle: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  axisNow: { fontSize: 14, color: colors.ink, fontWeight: '800', marginTop: 4, textAlign: 'center' },
  note: { fontSize: 12, color: colors.muted, lineHeight: 18, marginTop: 12 },
  waist: {
    marginTop: 16, backgroundColor: colors.panel2, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 14,
    borderWidth: 1, borderColor: colors.line2,
  },
  waistTitle: { fontSize: 14.5, fontWeight: '800', color: colors.ink },
  waistSub: { fontSize: 12.5, color: colors.mid, lineHeight: 19, marginTop: 4 },
  foot: { paddingHorizontal: 18, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg },
}));
