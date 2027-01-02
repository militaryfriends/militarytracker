/**
 * 관리자 탭(2026-11-29) — 관리자 계정(users.role == 'admin')에게만 아래 탭 바에 보인다. 관리자 기능은 여기에만 둔다.
 * 관리자가 아닌 계정이 주소로 들어오면 오늘 탭으로 돌려보낸다.
 * 2027-01-01: 위에서부터 숫자(가입 · 구독) → 자주 여는 회원 메뉴 → 앱 배포 → 시험. 되돌릴 수 없는 '코드푸시 모두 적용'은 맨 아래로 내렸다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { doc, onSnapshot } from 'firebase/firestore';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { FONT, PressableScale, PRESS_SCALE } from '../../src/ui';
import { Screen, TopBar, Body, Card, SectionLabel } from '../../src/components/ui';
import { showAlert } from '../../src/utils/alert';
import { useAuthStore } from '../../src/stores/authStore';
import { APP_CONFIG_PATH, requireLatestOtaNow } from '../../src/services/appConfig';
import { loadAdminHome, type AdminHome } from '../../src/services/adminHome';
import { appInfo } from '../../src/services/appInfo';
import { canFeedMess, feedMess, messFeedState, type MessFeedState } from '../../src/services/messFeed';
import { db } from '../../src/services/firebase';
import { setSocialTest, socialTestOn } from '../../src/services/socialTest';
import { socialParts } from '../../src/services/socialAuth';
import { SOCIAL } from '../../src/config/social';
import { fmtDate, fmtNum, t } from '../../src/i18n';

type Row = {
  icon: React.ComponentProps<typeof Ionicons>['name']; title: string; sub: string; onPress: () => void;
  /** 오른쪽에 보이는 지금 값 */
  value?: string;
  /** 할 일이 있다 — 값을 빨갛게 */
  todo?: boolean;
  danger?: boolean;
};
interface Config { ios: string; android: string; force: boolean; otaAt: number | null }

/** 다시 들어왔을 때 이보다 오래된 숫자는 새로 센다 */
const STALE_MS = 60_000;
/** 다른 탭에 다녀와도 바로 보이게 마지막 숫자를 앱이 켜져 있는 동안 둔다 */
let last: AdminHome | null = null;

const num = (n: number | null): string => (n === null ? '-' : fmtNum(n));
/** '6곳 · 1월 31일까지 · 1월 2일 받음' */
const messLine = (m: MessFeedState): string => (m.units
  ? t('{n}곳 · {d}까지 · {v}에 받음', { n: m.units, d: fmtDate(`${m.until}T12:00:00+09:00`, { month: 'short', day: 'numeric' }), v: time(m.at) })
  : t('지금 쓸 수 있는 식단이 없어요'));
const time = (v: string | number): string => fmtDate(v, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function AdminTab() {
  useThemeMode();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === 'admin';
  const [home, setHome] = useState<AdminHome | null>(last);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [social, setSocial] = useState(false);
  const [mess, setMess] = useState<MessFeedState | null>(null);
  const [messBusy, setMessBusy] = useState(false);
  const busy = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      last = await loadAdminHome();
      setHome(last);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, []);
  useFocusEffect(useCallback(() => {
    if (isAdmin && !(last && Date.now() - Date.parse(last.at) < STALE_MS)) void load();
  }, [isAdmin, load]));

  useFocusEffect(useCallback(() => { if (isAdmin) void messFeedState().then(setMess, () => {}); }, [isAdmin]));
  async function messNow() {
    if (messBusy) return;
    if (!canFeedMess) { showAlert('휴대폰 앱에서 받아 주세요', '웹에서는 국방부 사이트를 열 수 없어요.'); return; }
    setMessBusy(true);
    try {
      const r = await feedMess(true);
      const now = await messFeedState();
      setMess(now);
      showAlert(r.got ? '부대 식단을 새로 받았어요' : '새로 받지 못했어요', r.got ? messLine(now) : '국내 인터넷에서만 받을 수 있어요. 잠시 뒤 다시 눌러 주세요. 전에 받은 식단은 그대로 쓰여요.');
    } catch {
      showAlert('새로 받지 못했어요', '네트워크를 확인하고 다시 시도해주세요.');
    } finally { setMessBusy(false); }
  }

  useEffect(() => { void socialTestOn().then(setSocial); }, []);
  useEffect(() => (isAdmin ? onSnapshot(doc(db, ...APP_CONFIG_PATH), (snap) => {
    const ota = snap.get('otaRequiredAfter') as { toMillis?: () => number } | undefined;
    setCfg({
      ios: String(snap.get('storeIos') ?? ''), android: String(snap.get('storeAndroid') ?? ''), force: snap.get('storeForce') === true,
      otaAt: typeof ota?.toMillis === 'function' ? ota.toMillis() : null,
    });
  }, () => {}) : undefined), [isAdmin]);

  if (user && !isAdmin) return <Redirect href="/tabs/home" />;

  function confirmOtaNow() {
    const uid = user?.uid;
    if (!uid) return;
    // 1.1.4 스토어 빌드에 든 옛 OtaUpdater 는 다시 켜기를 여러 번 불러 아이폰이 꺼질 수 있다(고침은 1.1.5 빌드부터). 새로 깐 앱의 첫 실행이 여기 걸린다(12/26)
    showAlert('코드푸시 모두 적용', '스토어 1.1.4를 새로 깐 아이폰은 이걸 누르면 가입하다가 앱이 꺼질 수 있습니다. 누르지 않아도 다음에 켤 때 새 버전이 적용되니, 급한 고침일 때만 누르세요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '그래도 적용', style: 'destructive',
        onPress: () => {
          requireLatestOtaNow(uid)
            .then(() => showAlert('적용했습니다', '켜져 있는 앱은 곧 새 코드를 받아 다시 열립니다. 이 기기도 새 코드가 있으면 바로 다시 열립니다.'))
            .catch(() => showAlert('저장하지 못했습니다', '네트워크를 확인하고 다시 시도해주세요.'));
        },
      },
    ]);
  }

  /** 구글 · 애플 로그인 버튼을 이 폰에서만 — 진짜 폰에서 로그인해 본 뒤에 모두에게 연다(src/config/social.ts) */
  function toggleSocial() {
    const can = socialParts();
    if (!social && !can.google && !can.apple) {
      showAlert('이 앱에는 로그인 부품이 없어요', '안드로이드는 새 빌드 (26), 아이폰은 스토어 1.1.4부터 시험할 수 있어요.');
      return;
    }
    const on = !social;
    void setSocialTest(on).then(() => {
      setSocial(on);
      showAlert(on ? '이 폰에서만 켰어요' : '껐어요', on
        ? '로그아웃하면 로그인 화면에 버튼이 보여요. 앱에 가입하지 않은 계정으로 눌러 보세요.'
        : '이 폰에서도 버튼이 안 보여요.');
    }).catch(() => showAlert('저장하지 못했습니다', '다시 한 번 눌러 주세요.'));
  }

  const fresh = home?.newFeedback ?? 0;
  const groups: { label: string; rows: Row[] }[] = [
    {
      label: '회원',
      rows: [{
        icon: 'stats-chart-outline',
        title: '회원 현황',
        sub: '대기자 · 10만 코드 · 일반 가입을 한 번에. 누가 결제 수단까지 등록했는지, 회원 찾기, PREMIUM 바로 주기',
        value: home?.members != null && home.waitJoined !== null ? t('대기자 {a} · 그 외 {b} · 10만 코드 {c}', { a: num(home.waitJoined), b: num(Math.max(0, home.members - home.waitJoined)), c: num(home.event) }) : undefined,
        onPress: () => router.push('/profile/members'),
      }, {
        icon: 'chatbubble-ellipses-outline',
        title: '회원 의견',
        sub: '글 · 사진 · 기기 정보를 보고 답글 남기기',
        value: home?.newFeedback != null ? (fresh ? t('새 의견 {n}', { n: fmtNum(fresh) }) : t('새 의견 없음')) : undefined,
        todo: fresh > 0,
        onPress: () => router.push('/profile/feedback-admin'),
      }, {
        icon: 'people-outline',
        title: '대기자 명단 등록',
        sub: '신청 명단 CSV 넣기, 한 명 추가, 무료 기간 정하기',
        onPress: () => router.push('/profile/waitlist'),
      }],
    },
    {
      label: '앱 배포',
      rows: [{
        icon: 'arrow-up-circle-outline',
        title: '스토어 최신 버전 알림',
        sub: cfg
          ? [t('아이폰 {a} · 안드로이드 {b}', { a: cfg.ios || t('꺼짐'), b: cfg.android || t('꺼짐') }), cfg.force && t('꼭 업데이트')].filter(Boolean).join(' · ')
          : '낮은 버전을 쓰는 사람에게 업데이트 창 띄우기',
        onPress: () => router.push('/profile/app-version'),
      }],
    },
    {
      label: '자료',
      rows: [{
        icon: 'restaurant-outline',
        title: '부대 식단',
        sub: '국방부 공개 식단. 관리자가 앱을 켜면 저절로 새로 받아요. 누르면 지금 받아요',
        value: messBusy ? t('받는 중') : mess ? messLine(mess) : undefined,
        todo: !messBusy && !!mess && !mess.units,
        onPress: () => { void messNow(); },
      }],
    },
    {
      label: '이 폰에서 시험',
      rows: [{
        icon: 'barcode-outline',
        title: '바코드 읽기 시험',
        sub: '상품 바코드를 비추면 번호가 보여요. 회원 화면에는 없어요',
        onPress: () => router.push('/profile/scan-test'),
      },
      // 두 버튼을 모두에게 켠 뒤로는 시험할 것이 없다 — 하나라도 다시 끄면 저절로 나온다
      ...(SOCIAL.google && SOCIAL.apple ? [] : [{
        icon: social ? 'checkmark-circle' : 'log-in-outline',
        title: '구글 · 애플 로그인 시험',
        sub: social ? '이 폰에만 켜져 있어요. 누르면 꺼요' : '켜면 이 폰의 로그인 화면에만 버튼이 보여요. 회원에게는 안 보여요',
        onPress: toggleSocial,
      } satisfies Row])],
    },
    {
      label: '급할 때만',
      rows: [{
        icon: 'warning-outline',
        title: '방금 올린 코드푸시 모두 적용',
        sub: cfg?.otaAt
          ? t('코드푸시(eas update)를 올린 뒤에만 누르세요. 켜져 있는 앱까지 새 코드로 다시 열려요. 웹 · 서버 배포와는 상관없어요. 마지막 적용 {v}', { v: time(cfg.otaAt) })
          : '코드푸시(eas update)를 올린 뒤에만 누르세요. 켜져 있는 앱까지 새 코드로 다시 열려요. 웹 · 서버 배포와는 상관없어요.',
        danger: true,
        onPress: confirmOtaNow,
      }],
    },
  ];
  const app = appInfo();

  return (
    <Screen>
      <TopBar title="관리자" right={(
        <PressableScale onPress={() => { void load(); }} disabled={loading} style={s.reload} hitSlop={8}
          accessibilityRole="button" accessibilityLabel={t('다시 불러오기')}>
          {home ? <Text style={s.at}>{t('{v} 기준', { v: time(home.at) })}</Text> : null}
          {loading ? <ActivityIndicator size="small" color={colors.mid} /> : <Ionicons name="refresh" size={18} color={colors.ink} />}
        </PressableScale>
      )} />
      <Body tab>
        {failed ? <Text style={s.failed}>{home ? '새로 불러오지 못해 조금 전 숫자를 보여 드려요.' : '숫자를 불러오지 못했어요. 오른쪽 위를 눌러 다시 불러오세요.'}</Text> : null}
        <Numbers v={home} />
        {groups.map((g) => (
          <View key={g.label}>
            <SectionLabel>{g.label}</SectionLabel>
            <View style={s.group}>
              {g.rows.map((r, i) => <Item key={r.title} r={r} first={i === 0} />)}
            </View>
          </View>
        ))}
        <Text style={s.foot}>
          {t('{v} · 관리자 계정은 구독 기능이 모두 열리고 코치 횟수 제한이 없습니다.', { v: user?.email ?? '' })}
          {/* 웹은 스토어 버전과 상관없는 값이라 보이지 않는다 */}
          {app.runtime === 'web' ? null : <>{'\n'}{t('이 앱 {v}', { v: [app.runtime || app.version, app.update && t('코드 {u}', { u: app.update })].filter(Boolean).join(' · ') })}</>}
        </Text>
      </Body>
    </Screen>
  );
}

/** 오늘 가입 · 최근 7일 · 구독 */
function Numbers({ v }: { v: AdminHome | null }) {
  useThemeMode();
  const days = v?.days ?? [];
  const today = days[days.length - 1]?.n ?? null;
  const top = Math.max(1, ...days.map((d) => d.n ?? 0));
  return (
    <Card>
      <View style={s.heads}>
        <Figure label="오늘 가입" n={v ? num(today) : ''} big />
        <Figure label="전체 회원" n={v ? num(v.members) : ''} big right />
      </View>
      <View style={s.bars}>
        {(days.length ? days : Array.from({ length: 7 }, () => null)).map((d, i, all) => {
          const now = i === all.length - 1;
          return (
            <View key={i} style={s.bar} accessible accessibilityLabel={d ? t('{v} 가입 {n}명', { v: fmtDate(d.at, { month: 'short', day: 'numeric' }), n: num(d.n) }) : undefined}>
              <Text style={[s.barNum, now && s.barNow]} noTr>{d ? num(d.n) : ' '}</Text>
              <View style={s.barBox}><View style={[s.barFill, now && s.barFillNow, { height: `${d?.n ? Math.max(6, (d.n / top) * 100) : 0}%` }]} /></View>
              <Text style={[s.barDay, now && s.barNow]} noTr>{d ? fmtDate(d.at, { weekday: 'short' }) : ' '}</Text>
            </View>
          );
        })}
      </View>
      <View style={s.subs}>
        <Figure label="무료 기간" n={v ? num(v.free) : ''} />
        <Figure label="유료" n={v ? num(v.paying) : ''} />
        <Figure label="해지 예약" n={v ? num(v.stopping) : ''} />
        <Figure label="결제 실패" n={v ? num(v.failed) : ''} bad={!!v?.failed} />
      </View>
      <Text style={s.hint}>스토어에서 결제 수단을 등록한 구독만 세요. 해지와 결제 실패는 그 회원이 앱을 켜야 바뀌어요.</Text>
    </Card>
  );
}

function Figure({ label, n, big, right, bad }: { label: string; n: string; big?: boolean; right?: boolean; bad?: boolean }) {
  useThemeMode();
  return (
    <View style={[s.fig, right && s.figRight]} accessible>
      <Text style={[big ? s.figBig : s.figNum, bad && s.bad]} noTr numberOfLines={1} adjustsFontSizeToFit>{n || ' '}</Text>
      <Text style={s.figLabel} numberOfLines={2}>{label}</Text>
    </View>
  );
}

function Item({ r, first }: { r: Row; first: boolean }) {
  useThemeMode();
  return (
    <PressableScale scaleTo={PRESS_SCALE.card} style={[s.row, !first && s.rowLine]} onPress={r.onPress} accessibilityRole="button"
      accessibilityLabel={[t(r.title), r.value].filter(Boolean).join(', ')}>
      <Ionicons name={r.icon} size={20} color={r.danger ? colors.red : colors.mid} />
      <View style={s.rowBody}>
        <Text style={[s.title, r.danger && s.bad]}>{r.title}</Text>
        <Text style={s.sub}>{r.sub}</Text>
        {r.value ? <Text style={[s.value, r.todo && s.bad]}>{r.value}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  reload: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  at: { fontSize: 11.5, color: colors.muted },
  failed: { fontSize: 12.5, color: colors.ink, fontWeight: '600', marginBottom: 10, lineHeight: 18 },
  heads: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  fig: { flex: 1, minWidth: 0 },
  figRight: { alignItems: 'flex-end' },
  figBig: { fontFamily: FONT.num, fontSize: 36, lineHeight: 42, color: colors.ink, fontVariant: ['tabular-nums'] },
  figNum: { fontFamily: FONT.num, fontSize: 22, lineHeight: 26, color: colors.ink, fontVariant: ['tabular-nums'] },
  figLabel: { fontSize: 12, color: colors.muted, marginTop: 2, lineHeight: 16 },
  bad: { color: colors.red },
  bars: { flexDirection: 'row', gap: 8, marginTop: 14 },
  bar: { flex: 1, alignItems: 'center' },
  barNum: { fontSize: 11, color: colors.muted, fontVariant: ['tabular-nums'] },
  barBox: { height: 56, alignSelf: 'stretch', justifyContent: 'flex-end', marginTop: 4, borderBottomWidth: 1, borderBottomColor: colors.line2 },
  barFill: { borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: colors.muted, opacity: 0.45 },
  barFillNow: { backgroundColor: colors.ink, opacity: 1 },
  barDay: { fontSize: 11, color: colors.muted, marginTop: 4 },
  barNow: { color: colors.ink, fontWeight: '700' },
  subs: { flexDirection: 'row', gap: 10, marginTop: 18, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.line },
  hint: { fontSize: 11.5, color: colors.muted, lineHeight: 17, marginTop: 12 },
  group: { backgroundColor: colors.panel, borderRadius: 22, borderWidth: 1, borderColor: colors.line, marginBottom: 6, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, minHeight: 64 },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  rowBody: { flex: 1, minWidth: 0 },
  title: { fontSize: 14.5, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 12, color: colors.muted, marginTop: 3, lineHeight: 17 },
  value: { fontSize: 12.5, fontWeight: '700', color: colors.ink, marginTop: 4 },
  foot: { fontSize: 11.5, color: colors.muted, lineHeight: 18, marginTop: 14 },
}));
