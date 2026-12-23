/**
 * 관리자 · 대기자 명단 가져오기 — Tally 에서 내려받은 CSV 를 붙여 넣는다.
 * 기준일 이전 신청자는 3개월(90일), 이후는 1개월(30일) 무료 자격. 서버(subGrant)가 이메일 · 번호를 해시로만 저장한다.
 * 가입 이메일이 명단에 있으면 다음 접속 때 자동 확인, 번호만 낸 사람은 웹 구독 화면에 번호를 넣는다.
 * 2026-11-28 대표 결정: 무료 기간은 결제 수단을 등록해야 시작된다(스토어 결제창 — 끝나면 자동 결제, 그 전에 언제든 취소).
 *  · iOS 는 App Store 일회용 오퍼 코드를 아래 칸으로 넣어 둔다 — 대기자가 '무료 받기'를 누르면 한 명에 하나씩 나간다.
 *  · Android 는 Play Console 개발자 지정 혜택(태그 waitlist-3m · waitlist-1m)이라 여기서 넣을 것이 없다.
 *  설정 순서: docs/대기자-혜택-스토어-설정.md
 * 12/13: 맨 위에서 혜택 기간 방식(신청일 기준 · 모두 3개월 · 모두 1개월)을 실시간으로 바꾸고, 한 명씩도 넣는다.
 *  바꾸면 '무료 받기'를 아직 안 누른 확인된 사람에게 바로 적용된다(서버 waitlist.ts setWaitlistMode).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import { Text } from '../../src/components/Text';
import { httpsCallable } from 'firebase/functions';
import { colors, themed, useThemeMode } from '../../src/theme';
import { dashDate } from '../../src/utils/dateInput';
import { Screen, TopBar, Body, SectionLabel, PrimaryBtn, useSafeBack, EmptyState } from '../../src/components/ui';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { db, functions } from '../../src/services/firebase';
import { useAuthStore } from '../../src/stores/authStore';
import { showAlert } from '../../src/utils/alert';
import { PressableScale } from '../../src/ui';
import { OFFER_LABEL, parseOfferCodes, type WaitlistOffer } from '../../src/utils/waitlistOffer';
import { t } from '../../src/i18n';

type Stats = Record<WaitlistOffer, { free: number; assigned: number }>;
type Mode = 'date' | 'm3' | 'm1';
interface Info { mode: Mode; listed: number; eligible: number; claimed: number }

interface Row { email?: string; phone?: string; days: number }

/** 따옴표 · 줄바꿈이 든 칸까지 읽는 작은 CSV 파서 */
function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim())) out.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) out.push(row);
  return out;
}

function toRows(text: string, cutoff: string): { rows: Row[]; long: number; short: number } {
  const table = parseCsv(text.trim());
  if (table.length < 2) return { rows: [], long: 0, short: 0 };
  const head = table[0].map((h) => h.trim().toLowerCase());
  const col = (...keys: string[]) => head.findIndex((h) => keys.some((k) => h.includes(k)));
  const ei = col('이메일', 'email');
  const pi = col('휴대폰', '전화', 'phone');
  const ti = col('submitted', '제출', '신청일', 'created');
  const cut = Date.parse(`${cutoff}T23:59:59+09:00`);
  let long = 0;
  let short = 0;
  const rows = table.slice(1).map((r) => {
    const at = ti >= 0 ? Date.parse(String(r[ti] ?? '').trim().replace(' ', 'T')) : NaN;
    const days = Number.isFinite(cut) && Number.isFinite(at) && at > cut ? 30 : 90;
    if (days === 90) long++; else short++;
    return {
      email: ei >= 0 ? r[ei]?.trim() || undefined : undefined,
      phone: pi >= 0 ? r[pi]?.trim() || undefined : undefined,
      days,
    };
  }).filter((r) => r.email || r.phone);
  return { rows, long, short };
}

export default function WaitlistAdmin() {
  useThemeMode();
  const goBack = useSafeBack('/tabs/my');
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin');
  const [csv, setCsv] = useState('');
  const [cutoff, setCutoff] = useState('2026-10-31');
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(() => toRows(csv, cutoff), [csv, cutoff]);
  // iOS 혜택 코드(App Store 일회용 오퍼 코드)
  const [offer, setOffer] = useState<WaitlistOffer>('m3');
  const [codeExpires, setCodeExpires] = useState('');
  const [codeText, setCodeText] = useState('');
  const codes = useMemo(() => parseOfferCodes(codeText), [codeText]);
  const [stats, setStats] = useState<Stats | null>(null);
  // 혜택 기간 방식 · 사람 수
  const [info, setInfo] = useState<Info | null>(null);
  // 한 명 추가
  const [oneEmail, setOneEmail] = useState('');
  const [onePhone, setOnePhone] = useState('');
  const [oneOffer, setOneOffer] = useState<WaitlistOffer>('m3');

  const loadInfo = useCallback(async () => {
    try {
      const call = httpsCallable(functions, 'subGrant', { timeout: 30_000 });
      const res = await call({ waitlistInfo: true });
      setInfo(res.data as Info);
    } catch {
      setInfo(null);
    }
  }, []);
  useEffect(() => { if (isAdmin) loadInfo(); }, [isAdmin, loadInfo]);

  function modeLabel(m: Mode): string {
    return m === 'date' ? t('신청일 기준') : m === 'm3' ? t('모두 3개월') : t('모두 1개월');
  }

  function askMode(m: Mode) {
    if (busy || info?.mode === m) return;
    const who = info ? t('지금 확인된 {n}명(무료 받기 전)에게 바로 적용됩니다. 이미 무료 기간을 시작한 사람은 그대로입니다.', { n: info.eligible }) : '';
    showAlert(t('혜택 기간을 \'{v}\'(으)로 바꿀까요?', { v: modeLabel(m) }), who, [
      { text: t('취소'), style: 'cancel' },
      { text: t('바꾸기'), onPress: () => { setMode(m); } },
    ]);
  }

  async function setMode(m: Mode) {
    setBusy(true);
    try {
      const call = httpsCallable(functions, 'subGrant', { timeout: 60_000 });
      const res = await call({ waitlistMode: m });
      const d = res.data as { updated?: number };
      showAlert('완료', t('\'{v}\'(으)로 바꿨어요 · {n}명 기간 변경', { v: modeLabel(m), n: d.updated ?? 0 }));
      loadInfo();
    } catch (e) {
      showAlert('실패', (e as Error)?.message || '바꾸지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  // 지인 테스터 — 가입한 계정에 바로 맥스(서버 subGrant 의 관리자 지급, 12/16). 이메일로 계정을 찾는다(규칙: 관리자만 users 목록 조회)
  const [testerEmail, setTesterEmail] = useState('');
  const [testerDays, setTesterDays] = useState<90 | 30>(90);
  async function findUid(email: string): Promise<{ uid: string; name: string | null } | null> {
    // 가입 화면은 친 그대로 저장한다 — 친 대로 · 소문자 둘 다 찾는다
    const raw = testerEmail.trim();
    const q = query(collection(db, 'users'), where('email', 'in', [...new Set([raw, email])]), limit(1));
    const snap = await getDocs(q);
    const d = snap.docs[0];
    return d ? { uid: d.id, name: (d.data().displayName as string | null) ?? null } : null;
  }
  function askTester() {
    const email = testerEmail.trim().toLowerCase();
    if (!email || busy) return;
    setBusy(true);
    findUid(email).then((hit) => {
      setBusy(false);
      if (!hit) {
        showAlert('계정이 없어요', '이 이메일로 가입한 계정이 없어요. 먼저 앱에서 가입해 달라고 해 주세요.');
        return;
      }
      const label = testerDays === 90 ? '3개월' : '1개월';
      showAlert('맥스 주기', t('{who}에게 맥스 {label}을 줄까요? 결제 없이 바로 시작되고 끝나면 무료로 돌아갑니다.', { who: hit.name ? `${hit.name}(${email})` : email, label }), [
        { text: '취소', style: 'cancel' },
        { text: '주기', onPress: () => grantTester(hit.uid, email, label) },
      ]);
    }).catch((e) => {
      setBusy(false);
      showAlert('실패', (e as Error)?.message || '계정을 찾지 못했습니다.');
    });
  }
  async function grantTester(uid: string, email: string, label: string) {
    setBusy(true);
    try {
      const call = httpsCallable(functions, 'subGrant', { timeout: 30_000 });
      await call({ uid, days: testerDays, plan: 'max', note: '지인 테스터' }); // i18n-skip — 서버 기록용 메모
      showAlert('완료', t('{email}에 맥스 {label}을 줬어요. 앱을 다시 열면 바로 보여요.', { email, label }));
      setTesterEmail('');
    } catch (e) {
      showAlert('실패', (e as Error)?.message || '주지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  async function addOne() {
    const email = oneEmail.trim();
    const phone = onePhone.trim();
    if ((!email && !phone) || busy) return;
    setBusy(true);
    try {
      const call = httpsCallable(functions, 'subGrant', { timeout: 30_000 });
      const res = await call({ waitlist: [{ ...(email ? { email } : {}), ...(phone ? { phone } : {}), days: oneOffer === 'm3' ? 90 : 30 }] });
      const d = res.data as { added?: number };
      if (!d.added) {
        showAlert('안내', '이메일 또는 휴대폰 번호 형식을 확인해 주세요.');
      } else {
        showAlert('완료', t('{v} 추가했어요 ({o} 무료)', { v: email || phone, o: OFFER_LABEL[oneOffer] }));
        setOneEmail('');
        setOnePhone('');
        loadInfo();
      }
    } catch (e) {
      showAlert('실패', (e as Error)?.message || '추가하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  async function loadStats() {
    try {
      const call = httpsCallable(functions, 'subGrant', { timeout: 30_000 });
      const res = await call({ offerCodeStats: true });
      setStats(res.data as Stats);
    } catch (e) {
      showAlert('실패', (e as Error)?.message || '남은 코드를 불러오지 못했습니다.');
    }
  }

  async function uploadCodes() {
    if (!codes.length || busy) return;
    const expires = codeExpires.trim();
    if (expires && !/^\d{4}-\d{2}-\d{2}$/.test(expires)) {
      showAlert('안내', '만료일은 YYYY-MM-DD 로 넣어 주세요(비워 두면 만료일 없이 등록).');
      return;
    }
    setBusy(true);
    let added = 0;
    let skipped = 0;
    let sent = 0;
    try {
      // 함수 시간 한도(30초) 안에 끝나게 1,000개씩 나눠 보낸다
      const call = httpsCallable(functions, 'subGrant', { timeout: 60_000 });
      for (let i = 0; i < codes.length; i += 1000) {
        const chunk = codes.slice(i, i + 1000);
        const res = await call({ offerCodes: { offer, codes: chunk, ...(expires ? { expires } : {}) } });
        const d = res.data as { added?: number; skipped?: number };
        added += d.added ?? 0;
        skipped += d.skipped ?? 0;
        sent += chunk.length;
      }
      showAlert('완료', t('{OFFER_LABEL} 코드 {added}개 등록 · {skipped}개는 이미 있음', { OFFER_LABEL: OFFER_LABEL[offer], added, skipped }));
      setCodeText('');
      loadStats();
    } catch (e) {
      const done = sent ? t('\n(앞의 {sent}개는 등록됨 — 같은 목록을 다시 넣으면 나머지만 들어갑니다)', { sent }) : '';
      showAlert('실패', t('{v}{done}', { v: (e as Error)?.message || '등록하지 못했습니다.', done }));
    } finally {
      setBusy(false);
    }
  }

  async function upload() {
    if (!parsed.rows.length || busy) return;
    setBusy(true);
    try {
      const call = httpsCallable(functions, 'subGrant', { timeout: 60_000 });
      const res = await call({ waitlist: parsed.rows });
      const d = res.data as { added?: number; skipped?: number };
      showAlert('완료', t('{v}명 등록 · {v2}줄 건너뜀', { v: d.added ?? 0, v2: d.skipped ?? 0 }));
      setCsv('');
      loadInfo();
    } catch (e) {
      showAlert('실패', (e as Error)?.message || '등록하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <TopBar title="대기자 명단" onBack={goBack} />
      {!isAdmin ? (
        <EmptyState text="관리자만 사용할 수 있어요." />
      ) : (
        <Body>
          <Text style={s.lead}>
            Tally 응답을 CSV 로 내려받아 그대로 붙여 넣으세요. 이메일 · 휴대폰 번호는 서버에 해시로만 저장됩니다.
            명단에 있는 사람은 결제 수단을 등록하면 무료 기간을 받고, 무료 기간이 끝나면 월 구독으로 자동 결제됩니다(그 전에 언제든 취소).
          </Text>
          <SectionLabel>지인 테스터 — 바로 맥스 주기</SectionLabel>
          <Text style={s.lead}>
            가입한 계정 이메일을 넣으면 그 계정에 맥스를 바로 줍니다. 결제 수단 등록이 필요 없고, 기간이 끝나면 저절로 무료로 돌아갑니다(자동 결제 없음).
          </Text>
          <TextInput style={s.input} value={testerEmail} onChangeText={setTesterEmail} placeholder={t('가입한 계정 이메일')}
            placeholderTextColor={colors.placeholder} autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
            accessibilityLabel={t('가입한 계정 이메일')} />
          <View style={s.chips}>
            {([90, 30] as const).map((d) => (
              <PressableScale key={d} haptic="select" onPress={() => setTesterDays(d)} style={[s.chip, testerDays === d && s.chipOn]}
                accessibilityRole="button" accessibilityState={{ selected: testerDays === d }}>
                <Text style={[s.chipTxt, testerDays === d && s.chipTxtOn]}>{d === 90 ? '3개월' : '1개월'}</Text>
              </PressableScale>
            ))}
          </View>
          <PrimaryBtn label="이 계정에 맥스 주기" loading={busy} disabled={busy || !testerEmail.trim()} onPress={askTester} />

          <SectionLabel>혜택 기간</SectionLabel>
          <View style={s.chips}>
            {(['date', 'm3', 'm1'] as const).map((m) => (
              <PressableScale key={m} haptic="select" onPress={() => askMode(m)} disabled={busy || !info} dimDisabled={!info}
                style={[s.chip, info?.mode === m && s.chipOn]} accessibilityRole="button" accessibilityState={{ selected: info?.mode === m }}>
                <Text style={[s.chipTxt, info?.mode === m && s.chipTxtOn]}>{modeLabel(m)}</Text>
              </PressableScale>
            ))}
          </View>
          <Text style={s.lead}>
            {info
              ? t('명단 {listed}개 · 확인됨(무료 받기 전) {eligible}명 · 무료 기간 시작 {claimed}명', { listed: info.listed, eligible: info.eligible, claimed: info.claimed })
              : '불러오는 중…'}
            {'\n'}
            {info?.mode === 'date'
              ? '신청일 기준: 아래 기준일까지 신청 = 3개월, 이후 = 1개월(한 명 추가는 고른 기간).'
              : '모두 같은 기간으로 줍니다. 명단에 적힌 기간은 남아 있어 \'신청일 기준\'으로 돌리면 다시 쓰입니다.'}
          </Text>

          <SectionLabel>한 명 추가</SectionLabel>
          <TextInput style={s.input} value={oneEmail} onChangeText={setOneEmail} placeholder={t('이메일 (사전 신청 때 쓴 것)')}
            placeholderTextColor={colors.placeholder} autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
            accessibilityLabel={t('이메일')} />
          <TextInput style={s.input} value={onePhone} onChangeText={setOnePhone} placeholder={t('휴대폰 번호 (선택)')}
            placeholderTextColor={colors.placeholder} keyboardType="phone-pad" accessibilityLabel={t('휴대폰 번호')} />
          <View style={s.chips}>
            {(['m3', 'm1'] as const).map((k) => (
              <PressableScale key={k} haptic="select" onPress={() => setOneOffer(k)} style={[s.chip, oneOffer === k && s.chipOn]}
                accessibilityRole="button" accessibilityState={{ selected: oneOffer === k }}>
                <Text style={[s.chipTxt, oneOffer === k && s.chipTxtOn]}>{t('{OFFER_LABEL} 무료', { OFFER_LABEL: OFFER_LABEL[k] })}</Text>
              </PressableScale>
            ))}
          </View>
          <PrimaryBtn label="추가" loading={busy} disabled={(!oneEmail.trim() && !onePhone.trim()) || busy} onPress={addOne} />

          <View style={s.gap} />
          <SectionLabel>CSV 한꺼번에</SectionLabel>
          <SectionLabel>기준일 (이날까지 신청 = 3개월 무료, 이후 = 1개월 무료)</SectionLabel>
          <TextInput style={s.input} value={cutoff} onChangeText={(v) => setCutoff(dashDate(v))} keyboardType="number-pad" maxLength={10} placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.placeholder} autoCapitalize="none" accessibilityLabel={t('기준일')} />
          <SectionLabel>CSV</SectionLabel>
          <TextInput style={[s.input, s.area]} value={csv} onChangeText={setCsv} multiline
            placeholder={t('Submitted at,이름,이메일,휴대폰 번호\n…')} placeholderTextColor={colors.placeholder}
            autoCapitalize="none" autoCorrect={false} accessibilityLabel={t('CSV 붙여 넣기')} />
          <View style={s.sum}>
            <Text style={s.sumTxt}>
              {parsed.rows.length ? t('{length}명 · 3개월 {long} · 1개월 {short}', { length: parsed.rows.length, long: parsed.long, short: parsed.short }) : '읽은 줄 없음'}
            </Text>
          </View>
          <PrimaryBtn label="명단 등록" loading={busy} disabled={!parsed.rows.length || busy} onPress={upload} />

          <View style={s.gap} />
          <SectionLabel>iOS 혜택 코드 (App Store 일회용 오퍼 코드)</SectionLabel>
          <Text style={s.lead}>
            App Store Connect 에서 &apos;무료 3개월&apos; · &apos;무료 1개월&apos; 오퍼 코드를 일회용으로 만들고, 내려받은 코드 목록을 혜택을 골라 붙여 넣으세요.
            아이폰에서 대기자가 &apos;무료 받기&apos;를 누르면 한 명에 하나씩 나갑니다. Android 는 Play Console 혜택이라 넣을 것이 없습니다.
          </Text>
          <View style={s.chips}>
            {(['m3', 'm1'] as const).map((k) => (
              <PressableScale key={k} haptic="select" onPress={() => setOffer(k)} style={[s.chip, offer === k && s.chipOn]}
                accessibilityRole="button" accessibilityState={{ selected: offer === k }}>
                <Text style={[s.chipTxt, offer === k && s.chipTxtOn]}>{t('{OFFER_LABEL} 무료', { OFFER_LABEL: OFFER_LABEL[k] })}</Text>
              </PressableScale>
            ))}
          </View>
          <TextInput style={s.input} value={codeExpires} onChangeText={(v) => setCodeExpires(dashDate(v))} keyboardType="number-pad" maxLength={10}
            placeholder={t('코드 만료일 YYYY-MM-DD (콘솔에서 정한 날, 모르면 비움)')} placeholderTextColor={colors.placeholder}
            autoCapitalize="none" accessibilityLabel={t('코드 만료일')} />
          <TextInput style={[s.input, s.area]} value={codeText} onChangeText={setCodeText} multiline
            placeholder={t('코드 목록 (한 줄에 하나, CSV 그대로도 됩니다)')} placeholderTextColor={colors.placeholder}
            autoCapitalize="characters" autoCorrect={false} accessibilityLabel={t('오퍼 코드 붙여 넣기')} />
          <View style={s.sum}>
            <Text style={s.sumTxt}>{codes.length ? t('{OFFER_LABEL} 무료 코드 {length}개', { OFFER_LABEL: OFFER_LABEL[offer], length: codes.length }) : '읽은 코드 없음'}</Text>
          </View>
          <PrimaryBtn label="코드 등록" loading={busy} disabled={!codes.length || busy} onPress={uploadCodes} />
          <PressableScale onPress={loadStats} hitSlop={8} accessibilityRole="button" style={s.statsBtn}>
            <Text style={s.statsLink}>남은 코드 보기</Text>
          </PressableScale>
          {stats ? (
            <Text style={s.statsTxt}>
              {t('3개월 무료: 남음 {free} · 나감 {assigned}\n1개월 무료: 남음 {free2} · 나감 {assigned2}', { free: stats.m3.free, assigned: stats.m3.assigned, free2: stats.m1.free, assigned2: stats.m1.assigned })}
            </Text>
          ) : null}
        </Body>
      )}
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  lead: { fontSize: 13, color: colors.mid, lineHeight: 20, marginBottom: 12 },
  input: {
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2, borderRadius: 12,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: colors.ink, marginBottom: 12,
  },
  area: { minHeight: 180, textAlignVertical: 'top', fontSize: 12 },
  sum: { paddingVertical: 8 },
  sumTxt: { fontSize: 13, color: colors.ink, fontWeight: '600' },
  gap: { height: 28 },
  chips: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 18, borderWidth: 1, borderColor: colors.line2 },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipTxt: { fontSize: 13, fontWeight: '600', color: colors.mid },
  chipTxtOn: { color: colors.bg },
  statsBtn: { alignSelf: 'center', marginTop: 14 },
  statsLink: { fontSize: 13, color: colors.ink, fontWeight: '600', textDecorationLine: 'underline' },
  statsTxt: { fontSize: 13, color: colors.mid, lineHeight: 20, marginTop: 10, textAlign: 'center' },
}));
