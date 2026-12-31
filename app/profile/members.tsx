/**
 * 관리자 › 회원 찾기(2027-01-01) — 최근에 가입한 회원을 먼저 보이고, 이메일 · 이름으로 찾는다. 누르면 구독 상태와 MAX 바로 주기.
 * MAX 바로 주기는 대기자 명단 화면에 있던 것(12/16)을 옮겨 왔다. 몸 정보는 보이지 않는다(services/members.ts).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, TextInput, View } from 'react-native';
import { Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { PlanTag } from '../../src/components/PlanMark';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, PRESS_SCALE, Segmented } from '../../src/ui';
import { GhostBtn, Screen, TopBar, useSafeBack } from '../../src/components/ui';
import { useAuthStore } from '../../src/stores/authStore';
import { doneKey } from '../../src/hooks/useFieldChain';
import { showAlert } from '../../src/utils/alert';
import { isStoreSub, planOf, subPhase } from '../../src/utils/subscription';
import { findMembers, grantMax, recentMembers, type Member } from '../../src/services/members';
import { fmtDate, t } from '../../src/i18n';

/** 올해가 아니면 연도까지 */
const day = (iso: string): string => fmtDate(iso, { month: 'short', day: 'numeric', ...(new Date(iso).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' as const }) });
const time = (iso: string): string => fmtDate(iso, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const LOGIN: Record<Member['authProvider'], string> = { email: '이메일 가입', google: '구글 가입', apple: '애플 가입', kakao: '카카오 가입', naver: '네이버 가입' };

/** 지금 구독을 한 줄로 */
function subLine(m: Member): string {
  const { sub } = m;
  if (planOf(sub) === 'free') {
    if (sub.waitlist === 'eligible') return t('무료 자격 있음, 결제 수단 등록 전');
    return sub.status === 'expired' ? t('이용이 끝난 회원') : t('무료 회원');
  }
  const v = sub.expiresAt ? day(sub.expiresAt) : '';
  const phase = subPhase(sub);
  const until = phase === 'forever' ? t('기한 없음')
    : phase === 'checking' ? t('결제 확인 중')
    : phase === 'renews' ? (sub.status === 'trial' ? t('무료 기간, {v}부터 결제', { v }) : t('다음 결제 {v}', { v }))
    : t('{v}까지 이용', { v });
  const store = isStoreSub(sub) ? (sub.source === 'ios' ? t('아이폰 결제') : t('안드로이드 결제')) : t('결제 없이 받음');
  return `${store} · ${until}`;
}

export default function Members() {
  const mode = useThemeMode();
  const goBack = useSafeBack('/tabs/admin');
  const user = useAuthStore((st) => st.user);
  const isAdmin = user?.role === 'admin';
  const [q, setQ] = useState('');
  /** 지금 보이는 목록이 무엇을 찾은 것인가. 빈 글자면 최근 가입 */
  const [shown, setShown] = useState('');
  const [list, setList] = useState<Member[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const turn = useRef(0);

  const load = useCallback(async (word: string) => {
    const mine = ++turn.current;
    setLoading(true);
    try {
      const got = word ? await findMembers(word) : await recentMembers();
      if (mine !== turn.current) return;
      setList(got); setShown(word); setFailed(false);
      setOpen(word && got.length === 1 ? got[0].uid : null);
    } catch {
      if (mine === turn.current) setFailed(true);
    } finally {
      if (mine === turn.current) setLoading(false);
    }
  }, []);
  useEffect(() => { if (isAdmin) void load(''); }, [isAdmin, load]);

  if (user && !isAdmin) return <Redirect href="/tabs/home" />;

  const search = () => { void load(q.trim()); };
  return (
    <Screen>
      <TopBar title="회원 찾기" onBack={goBack} />
      <View style={s.findRow}>
        <TextInput style={s.find} value={q} onChangeText={(v) => { setQ(v); if (!v && shown) void load(''); }} onSubmitEditing={search}
          placeholder={t('이메일이나 이름의 앞부분')} placeholderTextColor={colors.placeholder} autoCapitalize="none" autoCorrect={false}
          accessibilityLabel={t('이메일이나 이름의 앞부분')} {...doneKey()} />
        <PressableScale style={s.go} onPress={search} accessibilityRole="button" accessibilityLabel={t('찾기')}>
          {loading ? <ActivityIndicator size="small" color={colors.bg} /> : <Ionicons name="search" size={18} color={colors.bg} />}
        </PressableScale>
      </View>
      <FlatList
        data={list ?? []}
        extraData={[mode, open]}
        keyExtractor={(m) => m.uid}
        contentContainerStyle={s.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading && !!list} onRefresh={() => { void load(shown); }} tintColor={colors.mid} />}
        ListHeaderComponent={<Text style={s.head}>{failed ? '불러오지 못했어요. 잠시 뒤 다시 눌러 주세요.' : shown ? t('\'{w}\'(으)로 시작하는 회원 {n}명', { w: shown, n: list?.length ?? 0 }) : '최근에 가입한 회원'}</Text>}
        ListEmptyComponent={list && !loading ? <Text style={s.none}>{shown ? '찾는 회원이 없어요. 앞 글자부터 정확히 넣어 주세요.' : '아직 가입한 회원이 없어요.'}</Text> : undefined}
        renderItem={({ item }) => (
          <Row m={item} open={open === item.uid} onToggle={() => setOpen((o) => (o === item.uid ? null : item.uid))} onChanged={() => { void load(shown); }} />
        )}
      />
    </Screen>
  );
}

function Row({ m, open, onToggle, onChanged }: { m: Member; open: boolean; onToggle: () => void; onChanged: () => void }) {
  useThemeMode();
  const plan = planOf(m.sub);
  const who = m.displayName || m.email || t('이름 없음');
  return (
    <View style={s.row}>
      <PressableScale scaleTo={PRESS_SCALE.card} onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <View style={s.rowTop}>
          <Text style={s.name} numberOfLines={1} noTr>{who}</Text>
          {m.role === 'admin' ? <Text style={s.admin}>관리자</Text> : null}
          {plan !== 'free' ? <PlanTag plan={plan} size={11} /> : null}
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
        </View>
        {m.displayName && m.email ? <Text style={s.mail} numberOfLines={1} noTr>{m.email}</Text> : null}
        <Text style={s.fact}>{t('가입 {v}', { v: time(m.createdAt) })} · {subLine(m)}</Text>
      </PressableScale>
      {open ? <Detail m={m} who={who} onChanged={onChanged} /> : null}
    </View>
  );
}

function Detail({ m, who, onChanged }: { m: Member; who: string; onChanged: () => void }) {
  useThemeMode();
  const [days, setDays] = useState<'90' | '30'>('90');
  const [busy, setBusy] = useState(false);
  // 스토어에서 구독 중인 사람에게는 줄 수 없다(서버도 거절한다) — 지급으로 덮으면 결제일이 사라진 채 스토어는 계속 돈을 받는다
  const storeOn = isStoreSub(m.sub) && planOf(m.sub) !== 'free';
  const label = days === '90' ? '3개월' : '1개월';
  function give() {
    setBusy(true);
    grantMax(m.uid, days === '90' ? 90 : 30)
      .then(() => { showAlert('완료', t('{email}에 MAX {label}을 줬어요. 앱을 다시 열면 바로 보여요.', { email: who, label: t(label) })); onChanged(); })
      .catch((e) => showAlert('실패', (e as Error)?.message || '주지 못했습니다.'))
      .finally(() => setBusy(false));
  }
  const ask = () => showAlert('MAX 주기', t('{who}에게 MAX {label}을 줄까요? 결제 없이 바로 시작되고 끝나면 무료로 돌아갑니다.', { who, label: t(label) }), [
    { text: '취소', style: 'cancel' },
    { text: '주기', onPress: give },
  ]);
  return (
    <View style={s.detail}>
      <Text style={s.fact}>{t(LOGIN[m.authProvider])} · {t('마지막으로 연 날 {v}', { v: day(m.lastLoginAt) })}</Text>
      {storeOn ? (
        <Text style={s.fact}>스토어에서 구독 중이라 MAX를 따로 줄 수 없어요. 구독이 끝난 뒤에 주세요.</Text>
      ) : (
        <>
          <Text style={s.giveLabel}>MAX 바로 주기 (결제 없음, 끝나면 무료로 돌아가요)</Text>
          <Segmented options={[{ value: '90', label: t('3개월') }, { value: '30', label: t('1개월') }]} value={days} onChange={setDays} label={t('MAX 바로 주기')} />
          <GhostBtn label="이 계정에 MAX 주기" onPress={ask} loading={busy} style={s.give} />
        </>
      )}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  findRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10 },
  find: {
    flex: 1, minWidth: 0, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2, borderRadius: 14,
    paddingHorizontal: 14, minHeight: 46, fontSize: 14, color: colors.ink,
  },
  go: { width: 50, minHeight: 46, borderRadius: 14, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: 16, paddingBottom: 60 },
  head: { fontSize: 13, fontWeight: '600', color: colors.muted, marginBottom: 10 },
  none: { fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 32, lineHeight: 20 },
  row: { borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: 14 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
  admin: { fontSize: 12, fontWeight: '700', color: colors.mid },
  mail: { fontSize: 13, color: colors.mid, marginTop: 2 },
  fact: { fontSize: 12.5, color: colors.muted, marginTop: 4, lineHeight: 18 },
  detail: { marginTop: 8, paddingTop: 4 },
  giveLabel: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 14, marginBottom: 8, lineHeight: 18 },
  give: { marginTop: 8 },
}));
