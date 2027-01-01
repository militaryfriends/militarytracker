/**
 * 관리자 · 대기자 명단 가져오기 — Tally 에서 내려받은 CSV 를 붙여 넣는다.
 * 기준일 이전 신청자는 3개월(90일), 이후는 1개월(30일) 무료 자격. 서버(subGrant)가 이메일 · 번호를 해시로만 저장한다.
 * 가입 이메일이 명단에 있으면 다음 접속 때 자동 확인, 이메일이 다르거나 인증이 안 되면 구독 화면에서 신청 때 적은 번호로 확인한다.
 * 2026-11-28 대표 결정: 무료 기간은 결제 수단을 등록해야 시작된다(스토어 결제창 — 끝나면 자동 결제, 그 전에 언제든 취소).
 *  코드는 쓰지 않는다(12/25 대표) — 두 스토어에 올려 둔 무료 혜택의 결제창을, 명단과 맞은 사람에게만 연다(utils/waitlistOffer.ts).
 *  설정 순서: docs/대기자-혜택-스토어-설정.md
 * 12/13: 맨 위에서 혜택 기간 방식(신청일 기준 · 모두 3개월 · 모두 1개월)을 실시간으로 바꾸고, 한 명씩도 넣는다.
 *  바꾸면 '무료 받기'를 아직 안 누른 확인된 사람에게 바로 적용된다(서버 waitlist.ts setWaitlistMode).
 * 2027-01-01: 웹에서는 CSV 파일을 바로 고른다. MAX 바로 주기는 '회원 현황'(members.tsx)로 옮겼다.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View, TextInput, StyleSheet } from 'react-native';
import { Text } from '../../src/components/Text';
import { httpsCallable } from 'firebase/functions';
import { colors, themed, useThemeMode } from '../../src/theme';
import { dashDate } from '../../src/utils/dateInput';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Body, Card, EmptyState, GhostBtn, PrimaryBtn, Screen, SectionLabel, TopBar, useSafeBack } from '../../src/components/ui';
import { functions } from '../../src/services/firebase';
import { useAuthStore } from '../../src/stores/authStore';
import { showAlert } from '../../src/utils/alert';
import { PressableScale, Segmented } from '../../src/ui';
import { toRows } from '../../src/utils/csvText';
import { canPickCsv, pickCsv } from '../../src/utils/csvFile';
import { OFFER_LABEL, type WaitlistOffer } from '../../src/utils/waitlistOffer';
import { fmtNum, t } from '../../src/i18n';

type Mode = 'date' | 'm3' | 'm1';
interface Info { mode: Mode; listed: number; eligible: number; claimed: number }

export default function WaitlistAdmin() {
  useThemeMode();
  const router = useRouter();
  const goBack = useSafeBack('/tabs/admin');
  const isAdmin = useAuthStore((s) => s.user?.role === 'admin');
  const [csv, setCsv] = useState('');
  const [cutoff, setCutoff] = useState('2026-10-31');
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(() => toRows(csv, cutoff), [csv, cutoff]);
  // 혜택 기간 방식 · 사람 수
  const [info, setInfo] = useState<Info | null>(null);
  const [infoFailed, setInfoFailed] = useState(false);
  // 한 명 추가
  const [oneEmail, setOneEmail] = useState('');
  const [onePhone, setOnePhone] = useState('');
  const [oneOffer, setOneOffer] = useState<WaitlistOffer>('m3');

  const loadInfo = useCallback(async () => {
    try {
      const call = httpsCallable(functions, 'subGrant', { timeout: 30_000 });
      const res = await call({ waitlistInfo: true });
      setInfo(res.data as Info);
      setInfoFailed(false);
    } catch {
      setInfo(null);
      setInfoFailed(true);
    }
  }, []);
  useEffect(() => { if (isAdmin) loadInfo(); }, [isAdmin, loadInfo]);

  function modeLabel(m: Mode): string {
    return m === 'date' ? t('신청일 기준') : m === 'm3' ? t('모두 3개월') : t('모두 1개월');
  }

  function askMode(m: Mode) {
    if (busy || !info || info.mode === m) return;
    const who = t('지금 확인된 {n}명(무료 받기 전)에게 바로 적용됩니다. 이미 무료 기간을 시작한 사람은 그대로입니다.', { n: info.eligible });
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
          <PressableScale style={s.now} onPress={() => router.push({ pathname: '/profile/members', params: { view: 'wait' } })} accessibilityRole="button">
            <View style={s.nowBody}>
              <Text style={s.nowTitle}>{info ? t('혜택을 확인한 대기자 {n}명 중 {m}명이 결제 수단을 등록했어요', { n: info.eligible + info.claimed, m: info.claimed }) : infoFailed ? '대기자 수를 불러오지 못했어요' : '불러오는 중…'}</Text>
              <Text style={s.nowSub}>{info ? t('등록된 이메일 · 번호 {n}개. 한 명씩 보려면 누르세요', { n: fmtNum(info.listed) }) : ' '}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </PressableScale>

          <SectionLabel>명단 한꺼번에 넣기</SectionLabel>
          <Card>
            <Text style={s.lead}>첫 줄에 이메일 · 휴대폰 번호 · 신청일 칸이 있는 CSV를 넣으세요. 이미 넣은 사람을 다시 넣어도 두 번 들어가지 않아요.</Text>
            {canPickCsv ? <GhostBtn label="CSV 파일 고르기" onPress={() => pickCsv(setCsv, () => showAlert('파일을 읽지 못했어요', 'CSV로 저장한 파일인지 확인해 주세요.'))} style={s.pick} /> : null}
            <TextInput style={[s.input, s.area]} value={csv} onChangeText={setCsv} multiline
              placeholder={canPickCsv ? t('또는 여기에 붙여 넣기') : t('Submitted at,이름,이메일,휴대폰 번호\n…')} placeholderTextColor={colors.placeholder}
              autoCapitalize="none" autoCorrect={false} accessibilityLabel={t('CSV 붙여 넣기')} />
            <Text style={s.label}>기준일 (이날까지 신청하면 3개월, 그 뒤는 1개월 무료)</Text>
            <TextInput style={s.input} value={cutoff} onChangeText={(v) => setCutoff(dashDate(v))} keyboardType="number-pad" maxLength={10} placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.placeholder} autoCapitalize="none" accessibilityLabel={t('기준일')} />
            <Text style={s.sum}>
              {parsed.rows.length ? t('{length}명 · 3개월 {long} · 1개월 {short}', { length: parsed.rows.length, long: parsed.long, short: parsed.short })
                : csv.trim() ? '읽은 사람이 없어요. 첫 줄에 이메일이나 휴대폰 칸이 있는지 확인해 주세요.' : '아직 넣은 명단이 없어요.'}
            </Text>
            <PrimaryBtn label="명단 등록" loading={busy} disabled={!parsed.rows.length || busy} onPress={upload} />
          </Card>

          <SectionLabel>한 명 추가</SectionLabel>
          <Card>
            <TextInput style={s.input} value={oneEmail} onChangeText={setOneEmail} placeholder={t('이메일 (사전 신청 때 쓴 것)')}
              placeholderTextColor={colors.placeholder} autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
              accessibilityLabel={t('이메일')} />
            <TextInput style={s.input} value={onePhone} onChangeText={setOnePhone} placeholder={t('휴대폰 번호 (선택)')}
              placeholderTextColor={colors.placeholder} keyboardType="phone-pad" accessibilityLabel={t('휴대폰 번호')} />
            <Segmented options={(['m3', 'm1'] as const).map((k) => ({ value: k, label: t('{OFFER_LABEL} 무료', { OFFER_LABEL: OFFER_LABEL[k] }) }))}
              value={oneOffer} onChange={setOneOffer} label={t('무료 기간')} />
            <GhostBtn label="추가" loading={busy} disabled={(!oneEmail.trim() && !onePhone.trim()) || busy} onPress={addOne} style={s.add} />
          </Card>

          <SectionLabel>무료 기간 정하기</SectionLabel>
          <Card>
            <Segmented options={(['date', 'm3', 'm1'] as const).map((m) => ({ value: m, label: modeLabel(m) }))}
              value={info?.mode ?? 'date'} onChange={askMode} label={t('무료 기간 정하기')} />
            <Text style={s.note}>
              {info?.mode === 'm3' || info?.mode === 'm1'
                ? '모두 같은 기간으로 줘요. 명단에 적힌 기간은 남아 있어 \'신청일 기준\'으로 돌리면 다시 쓰여요.'
                : '신청일 기준으로 명단에 적힌 기간을 그대로 줘요.'}
            </Text>
          </Card>
          <Text style={s.foot}>이메일과 번호는 서버에 알아볼 수 없게 바꿔 저장해요. 명단에 있는 사람은 결제 수단을 등록하면 무료 기간을 받고, 끝나면 월 구독으로 자동 결제돼요(그 전에 언제든 취소).</Text>
        </Body>
      )}
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  now: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.panel, borderRadius: 22, borderWidth: 1, borderColor: colors.line, paddingVertical: 14, paddingHorizontal: 16, marginTop: 4 },
  nowBody: { flex: 1, minWidth: 0 },
  nowTitle: { fontSize: 14.5, fontWeight: '700', color: colors.ink, lineHeight: 20 },
  nowSub: { fontSize: 12, color: colors.muted, marginTop: 3, lineHeight: 17 },
  lead: { fontSize: 13, color: colors.mid, lineHeight: 19, marginBottom: 12 },
  pick: { marginBottom: 10 },
  label: { fontSize: 12.5, fontWeight: '600', color: colors.muted, marginBottom: 6, lineHeight: 18 },
  input: {
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2, borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: 11, fontSize: 14, color: colors.ink, marginBottom: 10,
  },
  area: { minHeight: 120, maxHeight: 220, textAlignVertical: 'top', fontSize: 12 },
  sum: { fontSize: 13.5, color: colors.ink, fontWeight: '700', lineHeight: 19, marginTop: 4, marginBottom: 12 },
  add: { marginTop: 10 },
  note: { fontSize: 12.5, color: colors.muted, lineHeight: 18, marginTop: 10 },
  foot: { fontSize: 12, color: colors.muted, lineHeight: 18, marginTop: 6 },
}));
