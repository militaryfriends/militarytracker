/**
 * 관리자 › 회원 현황(2027-01-01 밤 대표 "10만 코드를 인스타에 뿌리면 대기자 아닌 사람들도 봐야 하는데, 통합적으로") —
 * '대기자 현황'과 '회원 찾기'를 하나로 합쳤다. 위 탭: 어디서 온 사람인가. 그 아래: 가입 → 결제 수단 등록 → 유료 사람 수, 그리고 한 명씩.
 * 사람을 누르면 가입 방법 · 마지막으로 연 날 · MAX 바로 주기. 열 때 서버가 스토어에 해지 · 갱신을 다시 묻는다(functions/src/waitlist.ts memberTrack).
 * 사전 신청 명단은 해시로만 두므로 가입 전인 신청자는 이름을 알 수 없다 — 수로만 보인다.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, Share, StyleSheet, TextInput, View as Box } from 'react-native';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { LineTabs } from '../../src/components/LineTabs';
import { PlanTag } from '../../src/components/PlanMark';
import { colors, themed, useThemeMode } from '../../src/theme';
import { FONT, PressableScale, PRESS_SCALE, Segmented } from '../../src/ui';
import { Card, EmptyState, GhostBtn, Screen, TopBar, useSafeBack } from '../../src/components/ui';
import { useAuthStore } from '../../src/stores/authStore';
import { doneKey } from '../../src/hooks/useFieldChain';
import { showAlert } from '../../src/utils/alert';
import { localDate } from '../../src/services/workoutService';
import { grantPremium, loadMembers } from '../../src/services/members';
import { listLeaveWhys } from '../../src/services/feedback';
import { inView, matches, STAGES, stagesOf, sumOf, VIEWS, type From, type MemberRow, type MemberTrack, type Stage, type Totals, type View } from '../../src/utils/memberTrack';
import { fmtDate, fmtNum, t } from '../../src/i18n';

const VIEW_LABEL: Record<View, string> = { all: '전체', wait: '대기자', event: '10만 코드', open: '일반 가입', code: '초대 코드' };
const FROM_LABEL: Record<From, string> = { m3: '대기자', m1: '대기자', event: '10만 코드', open: '일반 가입', code: '초대 코드' };
const STAGE_LABEL: Record<Stage, string> = {
  before: '확인 전', ready: '결제 등록 전', free: '무료 이용 중', stopping: '해지 예약',
  paying: '유료 이용 중', issue: '결제 실패', ended: '끝남', given: '결제 없이 받음',
};
/** 결제 수단까지 등록하고 지금 쓰는 사람 — 진하게 보인다 */
const ON: readonly Stage[] = ['free', 'paying'];
const LOGIN: Record<string, string> = { email: '이메일 가입', google: '구글 가입', apple: '애플 가입', kakao: '카카오 가입', naver: '네이버 가입' };
const FREE: Record<number, string> = { 90: '3개월 무료', 30: '1개월 무료', 14: '14일 무료' };

/** 올해가 아니면 연도까지. 'short' 라야 한국어가 '4월 1일'이 된다('numeric' 은 '4. 1.'이라 뒤에 '부터'가 붙으면 어색하다) */
const day = (iso: string): string => fmtDate(iso, { month: 'short', day: 'numeric', ...(new Date(iso).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' as const }) });
const time = (iso: string): string => fmtDate(iso, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
/** 10% 아래는 소수 한 자리까지 — 신청자가 많아 첫날에는 0% 로만 보인다 */
const pct = (n: number, of: number): string => {
  const v = of > 0 ? (n / of) * 100 : 0;
  return fmtNum(v < 10 ? Math.round(v * 10) / 10 : Math.round(v));
};

export default function Members() {
  const mode = useThemeMode();
  const goBack = useSafeBack('/tabs/admin');
  const start = useLocalSearchParams<{ view?: string }>().view as View | undefined;
  const user = useAuthStore((st) => st.user);
  const isAdmin = user?.role === 'admin';
  const [data, setData] = useState<MemberTrack | null>(null);
  const [whys, setWhys] = useState<Record<string, string> | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<View>(start && VIEWS.includes(start) ? start : 'all');
  const [stage, setStage] = useState<Stage | 'all'>('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  /** 목록이 잘렸을 때 서버에서 찾아 온 것 */
  const [deep, setDeep] = useState<{ word: string; people: MemberRow[] } | null>(null);
  const turn = useRef(0);

  const load = useCallback(async (find?: string) => {
    const mine = ++turn.current;
    setLoading(true);
    // 해지 이유는 곁들이는 것 : 못 읽어도 현황은 보인다
    listLeaveWhys().then(setWhys).catch(() => {});
    try {
      const got = await loadMembers(find);
      if (mine !== turn.current) return;
      if (find) setDeep({ word: find, people: got.people });
      else { setData(got); setDeep(null); }
      setFailed(false);
    } catch {
      if (mine === turn.current) setFailed(true);
    } finally {
      if (mine === turn.current) setLoading(false);
    }
  }, []);
  useEffect(() => { if (isAdmin) void load(); }, [isAdmin, load]);

  const word = q.trim().toLowerCase();
  const people = useMemo(() => {
    const from = deep && deep.word === word ? deep.people : data?.people ?? [];
    return from.filter((p) => inView(p, view) && (stage === 'all' || p.stage === stage) && matches(p, word));
  }, [data, deep, view, stage, word]);

  if (user && !isAdmin) return <Redirect href="/tabs/home" />;

  const pick = (v: View) => { setView(v); setStage('all'); setOpen(null); };
  const reload = () => { void load(); };
  return (
    <Screen>
      <TopBar title="회원 현황" onBack={goBack} right={(
        <PressableScale onPress={reload} disabled={loading} style={s.reload} hitSlop={8}
          accessibilityRole="button" accessibilityLabel={t('다시 불러오기')}>
          {data ? <Text style={s.at}>{t('{v} 기준', { v: time(data.at) })}</Text> : null}
          {loading ? <ActivityIndicator size="small" color={colors.mid} /> : <Ionicons name="refresh" size={18} color={colors.ink} />}
        </PressableScale>
      )} />
      {!data ? (
        failed && !loading
          ? <EmptyState text="불러오지 못했어요. 잠시 뒤 다시 눌러 주세요." cta="다시 불러오기" onCta={reload} />
          : <Box style={s.wait}><ActivityIndicator color={colors.mid} /><Text style={s.waitTxt}>스토어 결제 상태까지 확인하는 중이에요</Text></Box>
      ) : (
        <FlatList
          data={people}
          extraData={[mode, whys, open]}
          keyExtractor={(p) => p.uid}
          contentContainerStyle={s.list}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={20}
          refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} tintColor={colors.mid} />}
          ListHeaderComponent={(
            <Head data={data} failed={failed} view={view} onView={pick} stage={stage} onStage={setStage} q={q} onQ={setQ}
              mails={people.map((p) => p.email).filter((v): v is string => !!v)}
              onDeep={data.more > 0 && word && deep?.word !== word ? () => { void load(word); } : undefined} loading={loading} />
          )}
          ListEmptyComponent={<Text style={s.none}>{word ? '찾는 회원이 없어요.' : '여기에 해당하는 사람이 없어요.'}</Text>}
          renderItem={({ item }) => (
            <Person p={item} why={whys?.[item.uid]} whysRead={!!whys} open={open === item.uid}
              onToggle={() => setOpen((o) => (o === item.uid ? null : item.uid))} onChanged={reload} />
          )}
        />
      )}
    </Screen>
  );
}

/** 위쪽: 어디서 왔나 · 사람 수 · 찾기 · 단계 */
function Head({ data, failed, view, onView, stage, onStage, q, onQ, mails, onDeep, loading }: {
  data: MemberTrack; failed: boolean; view: View; onView: (v: View) => void; stage: Stage | 'all'; onStage: (v: Stage | 'all') => void;
  q: string; onQ: (v: string) => void; mails: string[]; onDeep?: () => void; loading: boolean;
}) {
  useThemeMode();
  const stages = stagesOf(data, view);
  const sum = sumOf(stages);
  const { wait, event } = data;
  /** 대기자는 사전 신청부터, 나머지는 가입부터 센다 */
  const applied = view === 'wait' ? wait.total.applied : null;
  const base = Math.max(1, applied ?? sum.joined);
  const today = localDate();
  const now = (at: (p: MemberRow) => string | null): number =>
    data.people.filter((p) => { const v = inView(p, view) ? at(p) : null; return !!v && localDate(new Date(v)) === today; }).length;
  const joinedToday = now((p) => p.joinedAt);
  const shown = STAGES.filter((v) => stages[v] || v === stage);
  return (
    <Box>
      {failed ? <Text style={s.stale}>새로 불러오지 못해 조금 전 숫자를 보여 드려요.</Text> : null}
      <LineTabs style={s.views} value={view} onChange={onView}
        options={VIEWS.filter((v) => v !== 'code' || v === view || sumOf(stagesOf(data, v)).joined > 0)
          .map((v) => ({ value: v, label: `${t(VIEW_LABEL[v])} ${fmtNum(sumOf(stagesOf(data, v)).joined)}` }))} />
      <Card style={s.sum}>
        {applied !== null ? <Step label="사전 신청" n={applied} ratio={1} /> : null}
        <Step label={view === 'event' ? '코드를 쓴 사람' : '앱 가입'} n={sum.joined} ratio={sum.joined / base}
          note={applied !== null ? t('신청자의 {p}% · 오늘 {n}명', { p: pct(sum.joined, applied), n: fmtNum(joinedToday) })
            : view === 'event' ? undefined : t('오늘 {n}명', { n: fmtNum(joinedToday) })} />
        <Step label="결제 수단 등록" n={sum.card} ratio={sum.card / base}
          note={t(view === 'event' ? '코드를 쓴 사람의 {p}% · 오늘 {n}명' : '가입자의 {p}% · 오늘 {n}명', { p: pct(sum.card, sum.joined), n: fmtNum(now((p) => p.cardAt)) })} />
        <Step label="유료로 이용 중" n={sum.paying} ratio={sum.paying / base}
          note={t('결제 등록한 사람의 {p}%', { p: pct(sum.paying, sum.card) })} last />
      </Card>

      {view === 'all' ? (
        <Card style={s.table}>
          <Line label="어디서 왔나" cells={[t('가입'), t('결제 등록'), t('유료')]} head />
          {(['wait', 'event', 'open', 'code'] as const).map((v) => {
            // 10만 코드 줄은 이 코드로 '시작한' 사람만 — 줄을 모두 더하면 전체가 된다
            const c = sumOf(v === 'event' ? data.count.event : stagesOf(data, v));
            return v === 'code' && !c.joined ? null : (
              <Line key={v} label={v === 'event' ? '10만 코드로 시작' : VIEW_LABEL[v]} cells={[fmtNum(c.joined), fmtNum(c.card), fmtNum(c.paying)]} onPress={() => onView(v)} />
            );
          })}
          {event.add ? <Text style={s.left}>{t('쓰던 기간에 10만 코드로 1개월을 더한 {n}명은 원래 줄에 셌어요.', { n: fmtNum(event.add) })}</Text> : null}
        </Card>
      ) : view === 'wait' ? (
        <Card style={s.split}>
          <Split label="3개월 무료" v={wait.m3} />
          <Split label="1개월 무료" v={wait.m1} />
          {wait.left ? <Text style={s.left}>{t('무료를 시작한 뒤 탈퇴한 사람 {n}명은 뺐어요.', { n: wait.left })}</Text> : null}
        </Card>
      ) : view === 'event' ? (
        <Card style={s.split}>
          <Pair label="코드로 새로 시작" v={t('{n}명', { n: fmtNum(event.start) })} />
          <Pair label="쓰던 기간에 1개월 더하기" v={event.add ? t('{n}명 중 {m}명 더해짐', { n: fmtNum(event.add), m: fmtNum(event.done) }) : t('{n}명', { n: 0 })} />
          <Text style={s.left}>1개월을 더한 사람은 대기자나 일반 가입에도 같이 보여요.</Text>
        </Card>
      ) : null}

      <TextInput style={s.find} value={q} onChangeText={onQ} placeholder={t('이름이나 이메일로 찾기')} placeholderTextColor={colors.placeholder}
        autoCapitalize="none" autoCorrect={false} accessibilityLabel={t('이름이나 이메일로 찾기')} {...doneKey()} />
      {data.more > 0 ? <Text style={s.cut}>{t('사람이 많아 최근 {n}명만 보여요. 더 오래된 회원은 이름이나 이메일을 넣고 찾으세요.', { n: fmtNum(data.people.length) })}</Text> : null}
      {onDeep ? <GhostBtn label="전체 회원에서 찾기" onPress={onDeep} loading={loading} style={s.deep} /> : null}
      <LineTabs style={s.tabs} value={stage} onChange={onStage}
        options={(['all', ...shown] as const).map((v) => ({
          value: v, label: [v === 'all' ? t('모든 단계') : t(STAGE_LABEL[v]), ...(v === 'all' ? [] : [fmtNum(stages[v] ?? 0)])].join(' '),
        }))} />
      {/* 보이는 사람에게만 따로 안내를 보낼 때(1/1 대표 "해당 유저들에게만") — 한 줄에 하나씩 */}
      {mails.length ? (
        <PressableScale style={s.export} onPress={() => { Share.share({ message: mails.join('\n') }).catch(() => {}); }} accessibilityRole="button">
          <Ionicons name="share-outline" size={15} color={colors.mid} />
          <Text style={s.exportTxt}>{t('{n}명 이메일 내보내기', { n: fmtNum(mails.length) })}</Text>
        </PressableScale>
      ) : null}
    </Box>
  );
}

function Step({ label, n, note, ratio, last }: { label: string; n: number; note?: string; ratio: number; last?: boolean }) {
  useThemeMode();
  return (
    <Box style={[s.step, last && s.stepLast]} accessible>
      <Box style={s.stepTop}>
        <Text style={s.stepLabel}>{label}</Text>
        <Text style={s.stepNum} noTr>{fmtNum(n)}</Text>
      </Box>
      <Box style={s.track}><Box style={[s.fill, { width: `${n > 0 ? Math.max(1.5, Math.min(1, ratio) * 100) : 0}%` }]} /></Box>
      {note ? <Text style={s.stepNote}>{note}</Text> : null}
    </Box>
  );
}

/** 표 한 줄 — 누르면 그 탭으로 */
function Line({ label, cells, head, onPress }: { label: string; cells: string[]; head?: boolean; onPress?: () => void }) {
  useThemeMode();
  const body = (
    <>
      <Text style={[s.cellName, head && s.cellHead]}>{label}</Text>
      {cells.map((c, i) => <Text key={i} style={[s.cell, head ? s.cellHead : s.cellNum]} noTr>{c}</Text>)}
      {head ? <Box style={s.cellGo} /> : <Ionicons style={s.cellGo} name="chevron-forward" size={14} color={colors.muted} />}
    </>
  );
  return onPress
    ? <PressableScale scaleTo={PRESS_SCALE.card} style={[s.line, s.lineTap]} onPress={onPress} accessibilityRole="button">{body}</PressableScale>
    : <Box style={s.line}>{body}</Box>;
}

function Pair({ label, v }: { label: string; v: string }) {
  useThemeMode();
  return (
    <Box style={s.splitRow}>
      <Text style={s.splitLabel}>{label}</Text>
      <Text style={s.splitTxt} noTr>{v}</Text>
    </Box>
  );
}
const Split = ({ label, v }: { label: string; v: Totals }) =>
  <Pair label={label} v={t('신청 {a} · 가입 {b} · 결제 등록 {c}', { a: fmtNum(v.applied), b: fmtNum(v.joined), c: fmtNum(v.card) })} />;

function untilText(p: MemberRow): string | null {
  if (!p.until || p.stage === 'before') return null;
  const v = day(p.until);
  if (p.stage === 'free') return t('{v}부터 결제', { v });
  if (p.stage === 'paying') return t('다음 결제 {v}', { v });
  if (p.stage === 'ended') return t('{v}에 끝남', { v });
  return t('{v}까지 이용', { v });
}

function Person({ p, why, whysRead, open, onToggle, onChanged }: {
  p: MemberRow; /** 보낸 해지 이유 */ why?: string; whysRead: boolean; open: boolean; onToggle: () => void; onChanged: () => void;
}) {
  useThemeMode();
  const who = p.name || p.email || t('이름 없음');
  const facts = [
    p.joinedAt ? t('가입 {v}', { v: time(p.joinedAt) }) : null,
    p.cardAt ? t('결제 등록 {v}', { v: time(p.cardAt) }) : null,
  ].filter(Boolean).join(' · ');
  const plan = [
    t(FROM_LABEL[p.from]),
    p.days && FREE[p.days] ? t(FREE[p.days]) : null,
    p.event === 'add' ? t('10만 코드 1개월 더하기 전') : p.event === 'done' ? t('10만 코드로 1개월 더함') : null,
    p.store ? (p.store === 'ios' ? t('아이폰 결제') : t('안드로이드 결제')) : null,
    untilText(p),
  ].filter(Boolean).join(' · ');
  return (
    <Box style={s.row}>
      <PressableScale scaleTo={PRESS_SCALE.card} onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Box style={s.rowTop}>
          <Text style={s.name} numberOfLines={1} noTr>{who}</Text>
          {p.admin ? <Text style={s.admin}>관리자</Text> : null}
          {p.plan === 'max' ? <PlanTag plan="max" size={11} /> : null}
          <Text style={[s.stage, ON.includes(p.stage) && s.stageOn, p.stage === 'issue' && s.stageBad]}>{STAGE_LABEL[p.stage]}</Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.muted} />
        </Box>
        {p.name && p.email ? <Text style={s.mail} numberOfLines={open ? undefined : 1} noTr selectable={open}>{p.email}</Text> : null}
        {facts ? <Text style={s.fact}>{facts}</Text> : null}
        <Text style={s.fact}>{plan}</Text>
        {p.stage === 'stopping' || (p.stage === 'ended' && why)
          ? why ? <Text style={s.why} noTr>{[t('해지 이유'), why].join('\n')}</Text>
            : whysRead ? <Text style={s.fact}>해지 이유는 아직 보내지 않았어요.</Text> : null
          : null}
        {p.stage === 'before' ? (
          <Text style={s.why}>{!p.using ? '오른쪽 위 새로고침을 누르면 확인돼요.'
            : p.until ? t('지금 쓰는 이용권이 {v}에 끝나면 저절로 확인돼요.', { v: day(p.until) })
            : '지금 이용권을 쓰고 있어요. 끝나면 저절로 확인돼요.'}</Text>
        ) : null}
      </PressableScale>
      {open ? <Detail p={p} who={who} onChanged={onChanged} /> : null}
    </Box>
  );
}

/** 가입 방법 · 마지막으로 연 날 · PREMIUM 바로 주기(12/16 대기자 명단 화면에서 옮겨 온 것) */
function Detail({ p, who, onChanged }: { p: MemberRow; who: string; onChanged: () => void }) {
  useThemeMode();
  const [days, setDays] = useState<'90' | '30'>('90');
  const [busy, setBusy] = useState(false);
  const label = days === '90' ? '3개월' : '1개월';
  function give() {
    setBusy(true);
    grantPremium(p.uid, days === '90' ? 90 : 30)
      .then(() => { showAlert('완료', t('{email}에 PREMIUM {label}을 줬어요. 앱을 다시 열면 바로 보여요.', { email: who, label: t(label) })); onChanged(); })
      .catch((e) => showAlert('실패', (e as Error)?.message || '주지 못했습니다.'))
      .finally(() => setBusy(false));
  }
  const ask = () => showAlert('PREMIUM 주기', t('{who}에게 PREMIUM {label}을 줄까요? 결제 없이 바로 시작되고 끝나면 무료로 돌아갑니다.', { who, label: t(label) }), [
    { text: '취소', style: 'cancel' },
    { text: '주기', onPress: give },
  ]);
  const about = [p.login && LOGIN[p.login] ? t(LOGIN[p.login]) : null, p.seenAt ? t('마지막으로 연 날 {v}', { v: day(p.seenAt) }) : null].filter(Boolean).join(' · ');
  return (
    <Box style={s.detail}>
      {about ? <Text style={s.fact}>{about}</Text> : null}
      {/* 스토어에서 구독 중인 사람에게는 줄 수 없다(서버도 거절한다) — 지급으로 덮으면 결제일이 사라진 채 스토어는 계속 돈을 받는다 */}
      {p.store && p.plan ? (
        <Text style={s.fact}>스토어에서 구독 중이라 PREMIUM을 따로 줄 수 없어요. 구독이 끝난 뒤에 주세요.</Text>
      ) : (
        <>
          <Text style={s.giveLabel}>PREMIUM 바로 주기 (결제 없음, 끝나면 무료로 돌아가요)</Text>
          <Segmented options={[{ value: '90', label: t('3개월') }, { value: '30', label: t('1개월') }]} value={days} onChange={setDays} label={t('PREMIUM 바로 주기')} />
          <GhostBtn label="이 계정에 PREMIUM 주기" onPress={ask} loading={busy} style={s.give} />
        </>
      )}
    </Box>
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
  views: { marginBottom: 12 },
  sum: { paddingBottom: 14 },
  step: { marginBottom: 16 },
  stepLast: { marginBottom: 0 },
  stepTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  stepLabel: { fontSize: 14, fontWeight: '700', color: colors.ink, flexShrink: 1 },
  stepNum: { fontFamily: FONT.num, fontSize: 24, lineHeight: 28, color: colors.ink, fontVariant: ['tabular-nums'] },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.panel3, marginTop: 6, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.ink },
  stepNote: { fontSize: 12, color: colors.muted, marginTop: 6, lineHeight: 17 },
  table: { paddingVertical: 12 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lineTap: { minHeight: 44, borderTopWidth: 1, borderTopColor: colors.line },
  cellName: { flex: 1.7, fontSize: 13.5, fontWeight: '700', color: colors.ink, lineHeight: 18 },
  cell: { flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
  cellHead: { fontSize: 11.5, fontWeight: '600', color: colors.muted, paddingBottom: 8 },
  cellNum: { fontSize: 14, fontWeight: '600', color: colors.ink },
  cellGo: { width: 14 },
  split: { gap: 8 },
  splitRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 12, rowGap: 2 },
  splitLabel: { fontSize: 13, fontWeight: '700', color: colors.ink },
  splitTxt: { fontSize: 13, color: colors.mid },
  left: { fontSize: 12, color: colors.muted, lineHeight: 17, marginTop: 4 },
  find: {
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2, borderRadius: 14,
    paddingHorizontal: 14, minHeight: 46, fontSize: 14, color: colors.ink, marginTop: 4,
  },
  cut: { fontSize: 12, color: colors.muted, lineHeight: 17, marginTop: 8 },
  deep: { marginTop: 8 },
  tabs: { marginTop: 6, marginBottom: 10 },
  none: { fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 32 },
  row: { paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.line },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
  admin: { fontSize: 12, fontWeight: '700', color: colors.mid },
  stage: { fontSize: 13, fontWeight: '600', color: colors.mid },
  stageOn: { color: colors.ink, fontWeight: '800' },
  stageBad: { color: colors.red, fontWeight: '800' },
  mail: { fontSize: 13, color: colors.mid, marginTop: 2 },
  fact: { fontSize: 12.5, color: colors.muted, marginTop: 4, lineHeight: 18 },
  why: { fontSize: 12.5, color: colors.ink, marginTop: 6, lineHeight: 18 },
  detail: { marginTop: 2 },
  giveLabel: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 14, marginBottom: 8, lineHeight: 18 },
  give: { marginTop: 8 },
}));
