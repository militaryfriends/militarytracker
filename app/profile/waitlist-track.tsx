/**
 * 관리자 › 대기자 현황(2027-01-01 대표 "대기자 중 누가 회원가입했고 누가 결제수단 등록해서 실제로 신청했는지 관리자가 한눈에").
 * 위: 신청 → 가입 → 결제 수단 등록 → 유료 전환의 사람 수. 아래: 가입한 사람 한 명씩, 지금 어디까지 왔는지.
 * 명단은 해시로만 두므로(waitlist.ts) 가입 전인 사람은 이름을 알 수 없다 — 수로만 보인다.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, Share, StyleSheet, TextInput, View } from 'react-native';
import { Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { LineTabs } from '../../src/components/LineTabs';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, FONT } from '../../src/ui';
import { Card, EmptyState, Screen, TopBar, useSafeBack } from '../../src/components/ui';
import { useAuthStore } from '../../src/stores/authStore';
import { doneKey } from '../../src/hooks/useFieldChain';
import { localDate } from '../../src/services/workoutService';
import { loadWaitlistTrack, TRACK_STAGES, type Track, type TrackPerson, type TrackStage, type TrackTotals } from '../../src/services/waitlistTrack';
import { listLeaveWhys } from '../../src/services/feedback';
import { fmtDate, fmtNum, t } from '../../src/i18n';

const STAGE_LABEL: Record<TrackStage, string> = {
  before: '확인 전', ready: '결제 등록 전', free: '무료 이용 중', stopping: '해지 예약',
  paying: '유료 이용 중', issue: '결제 실패', ended: '끝남', given: '직접 지급',
};
/** 결제 수단까지 등록하고 지금 쓰는 사람 — 진하게 보인다 */
const ON: readonly TrackStage[] = ['free', 'paying'];

// 'short' 라야 한국어가 '4월 1일'이 된다('numeric' 은 '4. 1.'이라 뒤에 '부터'가 붙으면 어색하다)
const day = (iso: string): string => fmtDate(iso, { month: 'short', day: 'numeric' });
const time = (iso: string): string => fmtDate(iso, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
/** 10% 아래는 소수 한 자리까지 — 신청자가 많아 첫날에는 0% 로만 보인다 */
const pct = (n: number, of: number): string => {
  const v = of > 0 ? (n / of) * 100 : 0;
  return fmtNum(v < 10 ? Math.round(v * 10) / 10 : Math.round(v));
};

export default function WaitlistTrack() {
  const mode = useThemeMode();
  const goBack = useSafeBack('/tabs/admin');
  const user = useAuthStore((st) => st.user);
  const isAdmin = user?.role === 'admin';
  const [data, setData] = useState<Track | null>(null);
  const [whys, setWhys] = useState<Record<string, string> | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState<TrackStage | 'all'>('all');
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    // 해지 이유는 곁들이는 것 : 못 읽어도 현황은 보인다
    listLeaveWhys().then(setWhys).catch(() => {});
    try {
      setData(await loadWaitlistTrack());
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { if (isAdmin) void load(); }, [isAdmin, load]);

  const people = useMemo(() => {
    const word = q.trim().toLowerCase();
    return (data?.people ?? []).filter((p) => (stage === 'all' || p.stage === stage)
      && (!word || `${p.name ?? ''} ${p.email ?? ''}`.toLowerCase().includes(word)));
  }, [data, stage, q]);

  if (user && !isAdmin) return <Redirect href="/tabs/home" />;

  return (
    <Screen>
      <TopBar title="대기자 현황" onBack={goBack} right={(
        <PressableScale onPress={() => { void load(); }} disabled={loading} style={s.reload} hitSlop={8}
          accessibilityRole="button" accessibilityLabel={t('다시 불러오기')}>
          {data ? <Text style={s.at}>{t('{v} 기준', { v: time(data.at) })}</Text> : null}
          {loading ? <ActivityIndicator size="small" color={colors.mid} /> : <Ionicons name="refresh" size={18} color={colors.ink} />}
        </PressableScale>
      )} />
      {!data ? (
        failed && !loading
          ? <EmptyState text="불러오지 못했어요. 잠시 뒤 다시 눌러 주세요." cta="다시 불러오기" onCta={() => { void load(); }} />
          : <View style={s.wait}><ActivityIndicator color={colors.mid} /><Text style={s.waitTxt}>스토어 결제 상태까지 확인하는 중이에요</Text></View>
      ) : (
        <FlatList
          data={people}
          extraData={[mode, whys]}
          keyExtractor={(p) => p.uid}
          contentContainerStyle={s.list}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={20}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.mid} />}
          ListHeaderComponent={<Head data={data} failed={failed} stage={stage} onStage={setStage} q={q} onQ={setQ} mails={people.map((p) => p.email).filter((v): v is string => !!v)} />}
          ListEmptyComponent={<Text style={s.none}>{data.people.length ? '여기에 해당하는 사람이 없어요.' : '아직 가입한 대기자가 없어요.'}</Text>}
          renderItem={({ item }) => <Person p={item} why={whys?.[item.uid]} whysRead={!!whys} />}
        />
      )}
    </Screen>
  );
}

/** 위쪽 요약 · 거르기 · 찾기 */
function Head({ data, failed, stage, onStage, q, onQ, mails }: {
  data: Track; failed: boolean; stage: TrackStage | 'all'; onStage: (v: TrackStage | 'all') => void; q: string; onQ: (v: string) => void; mails: string[];
}) {
  useThemeMode();
  const { total } = data;
  const today = localDate();
  const now = (pick: (p: TrackPerson) => string | null): number =>
    data.people.filter((p) => { const at = pick(p); return !!at && localDate(new Date(at)) === today; }).length;
  const joinedToday = now((p) => p.joinedAt);
  const cardToday = now((p) => p.cardAt);
  const count = (v: TrackStage): number => data.people.filter((p) => p.stage === v).length;
  const shown = TRACK_STAGES.filter((v) => count(v) > 0 || v === stage);
  return (
    <View>
      {failed ? <Text style={s.stale}>새로 불러오지 못해 조금 전 숫자를 보여 드려요.</Text> : null}
      <Card style={s.sum}>
        <Step label="사전 신청" n={total.applied} ratio={1} />
        <Step label="앱 가입" n={total.joined} ratio={total.joined / Math.max(1, total.applied)}
          note={t('신청자의 {p}% · 오늘 {n}명', { p: pct(total.joined, total.applied), n: joinedToday })} />
        <Step label="결제 수단 등록" n={total.card} ratio={total.card / Math.max(1, total.applied)}
          note={t('가입자의 {p}% · 오늘 {n}명', { p: pct(total.card, total.joined), n: cardToday })} />
        <Step label="유료로 이용 중" n={total.paying} ratio={total.paying / Math.max(1, total.applied)}
          note={t('결제 등록한 사람의 {p}%', { p: pct(total.paying, total.card) })} last />
      </Card>
      <Card style={s.split}>
        <Split label="3개월 무료" v={data.m3} />
        <Split label="1개월 무료" v={data.m1} />
        {data.event && data.event.start + data.event.add > 0 ? (
          <Text style={s.left}>{t('10만 이벤트 코드 · 새로 1개월 {a}명 · 1개월 더하기 {b}명(더해짐 {c}명)', { a: fmtNum(data.event.start), b: fmtNum(data.event.add), c: fmtNum(data.event.done) })}</Text>
        ) : null}
        {data.left ? <Text style={s.left}>{t('무료를 시작한 뒤 탈퇴한 사람 {n}명은 뺐어요.', { n: data.left })}</Text> : null}
      </Card>
      <TextInput style={s.find} value={q} onChangeText={onQ} placeholder={t('이름이나 이메일로 찾기')} placeholderTextColor={colors.placeholder}
        autoCapitalize="none" autoCorrect={false} accessibilityLabel={t('이름이나 이메일로 찾기')} {...doneKey()} />
      <LineTabs style={s.tabs} value={stage} onChange={onStage}
        options={(['all', ...shown] as const).map((v) => ({
          value: v, label: [v === 'all' ? t('전체') : t(STAGE_LABEL[v]), fmtNum(v === 'all' ? data.people.length : count(v))].join(' '),
        }))} />
      {/* 보이는 사람에게만 따로 안내를 보낼 때(1/1 대표 "해당 유저들에게만") — 한 줄에 하나씩 */}
      {mails.length ? (
        <PressableScale style={s.export} onPress={() => { Share.share({ message: mails.join('\n') }).catch(() => {}); }} accessibilityRole="button">
          <Ionicons name="share-outline" size={15} color={colors.mid} />
          <Text style={s.exportTxt}>{t('{n}명 이메일 내보내기', { n: fmtNum(mails.length) })}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

function Step({ label, n, note, ratio, last }: { label: string; n: number; note?: string; ratio: number; last?: boolean }) {
  useThemeMode();
  return (
    <View style={[s.step, last && s.stepLast]} accessible>
      <View style={s.stepTop}>
        <Text style={s.stepLabel}>{label}</Text>
        <Text style={s.stepNum} noTr>{fmtNum(n)}</Text>
      </View>
      <View style={s.track}><View style={[s.fill, { width: `${n > 0 ? Math.max(1.5, Math.min(1, ratio) * 100) : 0}%` }]} /></View>
      {note ? <Text style={s.stepNote}>{note}</Text> : null}
    </View>
  );
}

function Split({ label, v }: { label: string; v: TrackTotals }) {
  useThemeMode();
  return (
    <View style={s.splitRow}>
      <Text style={s.splitLabel}>{label}</Text>
      <Text style={s.splitTxt}>{t('신청 {a} · 가입 {b} · 결제 등록 {c}', { a: fmtNum(v.applied), b: fmtNum(v.joined), c: fmtNum(v.card) })}</Text>
    </View>
  );
}

function untilText(p: TrackPerson): string | null {
  if (!p.until || p.stage === 'before') return null;
  const v = day(p.until);
  if (p.stage === 'free') return t('{v}부터 결제', { v });
  if (p.stage === 'paying') return t('다음 결제 {v}', { v });
  if (p.stage === 'ended') return t('{v}에 끝남', { v });
  return t('{v}까지 이용', { v });
}

function Person({ p, why, whysRead }: { p: TrackPerson; /** 보낸 해지 이유 */ why?: string; whysRead: boolean }) {
  useThemeMode();
  const facts = [
    p.joinedAt ? t('가입 {v}', { v: time(p.joinedAt) }) : null,
    p.cardAt ? t('결제 등록 {v}', { v: time(p.cardAt) }) : null,
  ].filter(Boolean).join(' · ');
  const plan = [
    p.days === 90 ? t('3개월 무료') : t('1개월 무료'),
    p.store ? (p.store === 'ios' ? t('아이폰 결제') : t('안드로이드 결제')) : null,
    untilText(p),
  ].filter(Boolean).join(' · ');
  return (
    <View style={s.row} accessible>
      <View style={s.rowTop}>
        <Text style={s.name} numberOfLines={1} noTr>{p.name || p.email || t('이름 없음')}</Text>
        <Text style={[s.stage, ON.includes(p.stage) && s.stageOn, p.stage === 'issue' && s.stageBad]}>{STAGE_LABEL[p.stage]}</Text>
      </View>
      {p.name && p.email ? <Text style={s.mail} numberOfLines={1} noTr selectable>{p.email}</Text> : null}
      {facts ? <Text style={s.fact}>{facts}</Text> : null}
      <Text style={s.fact}>{plan}</Text>
      {p.stage === 'stopping' || (p.stage === 'ended' && why)
        ? why ? <Text style={s.why} selectable noTr>{[t('해지 이유'), why].join('\n')}</Text>
          : whysRead ? <Text style={s.fact}>해지 이유는 아직 보내지 않았어요.</Text> : null
        : null}
      {p.stage === 'before' ? (
        <Text style={s.why}>{!p.using ? '오른쪽 위 새로고침을 누르면 확인돼요.'
          : p.until ? t('지금 쓰는 이용권이 {v}에 끝나면 저절로 확인돼요.', { v: day(p.until) })
          : '지금 이용권을 쓰고 있어요. 끝나면 저절로 확인돼요.'}</Text>
      ) : null}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  export: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' },
  exportTxt: { fontSize: 12.5, fontWeight: '600', color: colors.mid },
  reload: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  at: { fontSize: 11.5, color: colors.muted },
  wait: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  waitTxt: { fontSize: 13, color: colors.muted },
  list: { paddingHorizontal: 16, paddingBottom: 60 },
  stale: { fontSize: 12.5, color: colors.ink, fontWeight: '600', marginBottom: 10, lineHeight: 18 },
  sum: { paddingBottom: 14 },
  step: { marginBottom: 16 },
  stepLast: { marginBottom: 0 },
  stepTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  stepLabel: { fontSize: 14, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  stepNum: { fontFamily: FONT.num, fontSize: 24, lineHeight: 28, color: colors.ink, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.panel3, marginTop: 6, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.ink },
  stepNote: { fontSize: 12, color: colors.muted, marginTop: 6, lineHeight: 17 },
  split: { gap: 8 },
  splitRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, rowGap: 2 },
  splitLabel: { fontSize: 13, fontWeight: '700', color: colors.ink },
  splitTxt: { fontSize: 13, color: colors.mid },
  left: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  find: {
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2, borderRadius: 14,
    paddingHorizontal: 14, minHeight: 46, fontSize: 14, color: colors.ink, marginTop: 4,
  },
  tabs: { marginTop: 6, marginBottom: 10 },
  none: { fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 32 },
  row: { paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.line },
  rowTop: { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
  name: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
  stage: { fontSize: 13, fontWeight: '600', color: colors.mid },
  stageOn: { color: colors.ink, fontWeight: '800' },
  stageBad: { color: colors.red, fontWeight: '800' },
  mail: { fontSize: 13, color: colors.mid, marginTop: 2 },
  fact: { fontSize: 12.5, color: colors.muted, marginTop: 4, lineHeight: 18 },
  why: { fontSize: 12.5, color: colors.ink, marginTop: 6, lineHeight: 18 },
}));
