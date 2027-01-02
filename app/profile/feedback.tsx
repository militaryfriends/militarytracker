/**
 * 의견 · 오류 보내기(12/14, 지인 테스트) — 홈 위 '의견' 버튼 · 설정에서 들어온다(12/23).
 * 아래 '내가 보낸 의견'에서 보낸 것을 다시 보고, 운영자가 확인하기 전이면 고친다. 운영자 답글도 여기에 보인다.
 * 종류 · 글 · 사진(최대 4장, 스크린샷 권장)을 보내면 관리자 탭 › 테스터 의견에 모인다. 앱 버전 · 코드 푸시 · 기기는 저절로 붙는다.
 */
import { useCallback, useEffect, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, haptic } from '../../src/ui';
import { Screen, TopBar, PrimaryBtn, useSafeBack } from '../../src/components/ui';
import { showAlert } from '../../src/utils/alert';
import { useAuthStore } from '../../src/stores/authStore';
import { useAppStore } from '../../src/stores/appStore';
import { usePhotoPicker } from '../../src/components/feedback/PhotoPicker';
import { pickFailText } from '../../src/components/feedback/shrink';
import {
  FEEDBACK_MAX_PHOTOS, FEEDBACK_MAX_TEXT, editMyFeedback, listMyFeedback, sendFeedback, type Feedback, type FeedbackKind,
} from '../../src/services/feedback';
import { LEAVE_WHERE } from '../../src/data/leaveWhy';
import { clearShot, peekShot } from '../../src/services/feedbackShot';
import { fmtDate, t } from '../../src/i18n';

const KINDS: { value: FeedbackKind; label: string; hint: string }[] = [
  { value: 'bug', label: '오류', hint: '멈춤 · 잘못된 숫자 · 안 눌림' },
  { value: 'ux', label: '불편', hint: '찾기 어려움 · 헷갈리는 말' },
  { value: 'idea', label: '제안', hint: '있었으면 하는 기능' },
  { value: 'etc', label: '기타', hint: '그 밖의 이야기' },
];

/** 같이 보내는 코치 답의 길이 */
const REPLY_MAX = 600;
/** 같이 보내는 회원의 말 하나의 길이 */
const ASK_MAX = 200;

export default function FeedbackScreen() {
  useThemeMode();
  const goBack = useSafeBack('/tabs/home');
  const { from, wrong } = useLocalSearchParams<{ from?: string; wrong?: string }>();
  // 코치 답 아래 '이 답이 틀렸어요'로 왔으면 그 답을 같이 보낸다 — 무엇을 보내는지 화면에 보인다
  const [reply] = useState(() => (wrong ? useAppStore.getState().chat.find((m) => m.role === 'assistant' && String(m.at) === wrong)?.content.trim().slice(0, REPLY_MAX) ?? '' : ''));
  // 무엇을 물었는지도 같이(1/2) — 답만 오면 왜 틀렸는지 알 수 없었다. 바로 앞의 말 둘까지, 이것도 화면에 보인다
  const [asked] = useState(() => {
    if (!wrong) return '';
    const chat = useAppStore.getState().chat;
    const i = chat.findIndex((m) => m.role === 'assistant' && String(m.at) === wrong);
    return i < 0 ? '' : chat.slice(0, i).filter((m) => m.role === 'user').slice(-2).map((m) => m.content.trim().slice(0, ASK_MAX)).join('\n');
  });
  const max = reply ? FEEDBACK_MAX_TEXT - REPLY_MAX - 2 * ASK_MAX - 60 : FEEDBACK_MAX_TEXT;
  const user = useAuthStore((st) => st.user);
  const picker = usePhotoPicker();
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [text, setText] = useState('');
  // 방금 보던 화면 한 장이 저절로 붙어 있다(12/31, services/feedbackShot.ts). 부품이 없는 빌드 · 웹은 빈 채로 연다
  const [auto] = useState(peekShot);
  useEffect(() => clearShot(), []);
  const [photos, setPhotos] = useState<string[]>(() => (auto ? [auto] : []));
  const [busy, setBusy] = useState<'pick' | 'send' | null>(null);

  const left = FEEDBACK_MAX_PHOTOS - photos.length;
  const canSend = text.trim().length >= 2 && !busy;
  // 내가 보낸 의견 — 보내고 나면 다시 읽는다
  const [mine, setMine] = useState<Feedback[] | null>(null);
  const loadMine = useCallback(() => { listMyFeedback().then(setMine).catch(() => setMine((v) => v ?? [])); }, []);
  useEffect(() => { loadMine(); }, [loadMine]);

  async function addPhotos() {
    if (busy || left <= 0) return;
    setBusy('pick');
    try {
      const { photos: got, failed } = await picker.pickReport(left);
      if (got.length) {
        haptic.select();
        setPhotos((p) => [...p, ...got].slice(0, FEEDBACK_MAX_PHOTOS));
      }
      // 고른 사진 중 못 읽은 것이 있으면 알린다(12/21) — 예전엔 그 사진만 말없이 빠졌다
      if (failed.length) {
        haptic.warn();
        showAlert(t('사진 {n}장을 넣지 못했어요', { n: failed.length }), pickFailText(failed[0]));
      }
    } finally {
      setBusy(null);
    }
  }

  async function send() {
    if (!canSend) return;
    setBusy('send');
    try {
      await sendFeedback({ kind, text: reply ? [text.trim(), ...(asked ? ['', t('내가 한 말'), asked] : []), '', t('코치 답'), reply].join('\n') : text, photos, where: typeof from === 'string' ? from : '', name: user?.displayName ?? '' });
      haptic.success();
      if (reply) { showAlert('보냈어요', '알려 주셔서 고마워요. 어디가 틀렸는지 확인하고 고칠게요.'); goBack(); return; }
      showAlert('보냈어요', "고맙습니다. 확인하고 고쳐 둘게요. 보낸 글은 아래 '내가 보낸 의견'에서 다시 보고 고칠 수 있어요.");
      setText('');
      setPhotos([]);
      loadMine();
    } catch {
      haptic.error();
      showAlert('보내지 못했어요', '연결을 확인하고 다시 보내 주세요. 쓴 글은 그대로 있어요.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen>
      <TopBar title="의견 · 오류 보내기" onBack={goBack} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={s.lead}>
            {reply ? '죄송해요. 어디가 틀렸는지 한 줄만 알려 주세요.' : '써 보면서 이상하거나 불편한 점을 알려 주세요. 화면을 찍은 사진(스크린샷)을 같이 보내 주시면 가장 빨리 고칠 수 있어요.'}
          </Text>
          {reply ? (
            <View style={s.reply}>
              {asked ? <Text style={s.replyHead}>같이 보내는 내가 한 말</Text> : null}
              {asked ? <Text noTr style={[s.replyTxt, { marginBottom: 12 }]}>{asked}</Text> : null}
              <Text style={s.replyHead}>같이 보내는 코치 답</Text>
              <Text noTr style={s.replyTxt}>{reply}</Text>
            </View>
          ) : null}

          {reply ? null : <Text style={s.label}>어떤 내용인가요?</Text>}
          {reply ? null : <View style={s.kinds}>
            {KINDS.map((k) => {
              const on = kind === k.value;
              return (
                <PressableScale key={k.value} haptic="select" onPress={() => setKind(k.value)}
                  style={[s.kind, on && s.kindOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                  <Text style={[s.kindTxt, on && s.kindTxtOn]}>{k.label}</Text>
                  <Text style={[s.kindHint, on && s.kindHintOn]} numberOfLines={2}>{k.hint}</Text>
                </PressableScale>
              );
            })}
          </View>}

          <Text style={s.label}>{reply ? '어디가 틀렸나요?' : '무슨 일이 있었나요?'}</Text>
          <TextInput
            value={text}
            onChangeText={(v) => setText(v.slice(0, max))}
            placeholder={reply ? t('예: 저는 벤치프레스를 한 적이 없어요.') : t('예: 운동 끝내기를 눌렀는데 기록이 안 남았어요. 어디서 무엇을 눌렀는지 적어 주시면 좋아요.')}
            placeholderTextColor={colors.muted}
            multiline
            textAlignVertical="top"
            style={s.input}
            accessibilityLabel={reply ? t('어디가 틀렸나요?') : t('무슨 일이 있었나요?')}
          />
          <Text style={s.count}>{text.length} / {max}</Text>

          <Text style={s.label}>{t('사진 ({n}/{max})', { n: photos.length, max: FEEDBACK_MAX_PHOTOS })}</Text>
          {picker.available || photos.length ? (
            <View style={s.photos}>
              {photos.map((p, i) => (
                <View key={i} style={s.thumbWrap}>
                  <Image source={{ uri: p }} style={s.thumb} />
                  <PressableScale hitSlop={8} style={s.remove} onPress={() => setPhotos((ps) => ps.filter((_, j) => j !== i))}
                    accessibilityRole="button" accessibilityLabel={t('사진 빼기')}>
                    <Ionicons name="close" size={14} color="#FFFFFF" />
                  </PressableScale>
                </View>
              ))}
              {left > 0 && picker.available ? (
                <PressableScale style={[s.thumb, s.add]} onPress={addPhotos} disabled={!!busy}
                  accessibilityRole="button" accessibilityLabel={t('사진 추가')}>
                  <Ionicons name="image-outline" size={22} color={colors.mid} />
                  <Text style={s.addTxt}>{busy === 'pick' ? t('고르는 중') : t('사진 추가')}</Text>
                </PressableScale>
              ) : null}
            </View>
          ) : (
            <Text style={s.note}>이 버전에서는 사진을 붙일 수 없어요. 글로 자세히 적어 주세요.</Text>
          )}
          {auto && photos.includes(auto) ? <Text style={s.note}>방금 보던 화면이 저절로 붙었어요. 보내고 싶지 않으면 ×를 눌러 빼 주세요.</Text> : null}

          <Text style={s.note}>
            앱 버전 · 기기 종류 · 보낸 화면이 함께 전송돼요(문제를 다시 확인하려고). 보낸 내용은 나와 운영자만 봅니다.
          </Text>

          <PrimaryBtn label={busy === 'send' ? '보내는 중…' : '보내기'} loading={busy === 'send'} disabled={!canSend} onPress={send} style={s.send} />

          <Text style={[s.label, { marginTop: 34 }]}>{t('내가 보낸 의견 {n}', { n: mine?.length ?? 0 })}</Text>
          {mine === null ? <Text style={s.note}>불러오는 중</Text>
            : mine.length === 0 ? <Text style={s.note}>아직 보낸 의견이 없어요. 보내면 여기에 모이고, 운영자 답글도 여기서 볼 수 있어요.</Text>
            : mine.map((f) => <MineCard key={f.id} f={f} onSaved={loadMine} />)}
        </ScrollView>
      </KeyboardAvoidingView>
      {picker.element}
    </Screen>
  );
}

const STATUS_TXT: Record<string, string> = { new: '보냄 · 확인 전', seen: '확인함', fixed: '고침' };

/** 내가 보낸 의견 한 건 — 확인 전이면 종류 · 글을 고칠 수 있고, 확인 뒤에는 읽기만. 운영자 답글이 있으면 아래에 */
function MineCard({ f, onSaved }: { f: Feedback; onSaved: () => void }) {
  useThemeMode();
  const st = f.status ?? 'new';
  const [edit, setEdit] = useState(false);
  const [kind, setKind] = useState<FeedbackKind>(f.kind);
  const [text, setText] = useState(f.text);
  const [busy, setBusy] = useState(false);
  const label = f.where === LEAVE_WHERE ? '해지 이유' : KINDS.find((k) => k.value === f.kind)?.label ?? '기타';
  async function save() {
    if (busy || text.trim().length < 2) return;
    setBusy(true);
    try {
      await editMyFeedback(f.id, { kind, text });
      haptic.success();
      setEdit(false);
      onSaved();
    } catch {
      haptic.error();
      showAlert('고치지 못했어요', '운영자가 이미 확인했거나 연결이 끊겼어요. 새 의견으로 보내 주세요.');
      onSaved();
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={s.mine}>
      <View style={s.mineHead}>
        <Text style={s.mineKind}>{t(label)}</Text>
        <Text style={s.mineWhen}>{fmtDate(new Date(f.createdAt), { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}{f.editedAt ? t(' · 고침') : ''}</Text>
        {f.photos ? <Text style={s.mineWhen}>{t('사진 {n}장', { n: f.photos })}</Text> : null}
        <View style={{ flex: 1 }} />
        <Text style={[s.mineStatus, st !== 'new' && s.mineStatusOn]}>{t(STATUS_TXT[st] ?? '확인함')}</Text>
      </View>
      {edit ? (
        <>
          <View style={[s.kinds, { marginTop: 10 }]}>
            {KINDS.map((k) => (
              <PressableScale key={k.value} haptic="select" onPress={() => setKind(k.value)} style={[s.mineChip, kind === k.value && s.kindOn]}
                accessibilityRole="radio" accessibilityState={{ selected: kind === k.value }}>
                <Text style={[s.mineChipTxt, kind === k.value && s.kindTxtOn]}>{k.label}</Text>
              </PressableScale>
            ))}
          </View>
          <TextInput value={text} onChangeText={(v) => setText(v.slice(0, FEEDBACK_MAX_TEXT))} multiline textAlignVertical="top"
            style={[s.input, { minHeight: 100, marginTop: 10 }]} accessibilityLabel={t('의견 고치기')} />
          <View style={s.mineBtns}>
            <PressableScale style={s.mineBtn} onPress={() => { setEdit(false); setKind(f.kind); setText(f.text); }} accessibilityRole="button">
              <Text style={s.mineBtnTxt}>취소</Text>
            </PressableScale>
            <PressableScale style={[s.mineBtn, s.mineBtnOn]} onPress={save} disabled={busy || text.trim().length < 2} accessibilityRole="button">
              <Text style={[s.mineBtnTxt, s.mineBtnTxtOn]}>{busy ? '저장 중…' : '저장'}</Text>
            </PressableScale>
          </View>
        </>
      ) : (
        <>
          <Text style={s.mineText}>{f.text}</Text>
          {f.reply ? (
            <View style={s.reply}>
              <Text style={s.replyHead}>운영자 답글</Text>
              <Text style={s.replyTxt}>{f.reply}</Text>
            </View>
          ) : null}
          {st === 'new' ? (
            <PressableScale style={s.mineEdit} hitSlop={8} onPress={() => setEdit(true)} accessibilityRole="button">
              <Ionicons name="create-outline" size={14} color={colors.ink} />
              <Text style={s.mineEditTxt}>고치기</Text>
            </PressableScale>
          ) : <Text style={s.mineLock}>운영자가 확인한 의견은 고칠 수 없어요. 더 할 말은 새 의견으로 보내 주세요.</Text>}
        </>
      )}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  mine: { borderRadius: 18, padding: 14, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line, marginBottom: 10 },
  mineHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  mineKind: { fontSize: 12.5, fontWeight: '800', color: colors.ink },
  mineWhen: { fontSize: 11.5, color: colors.muted },
  mineStatus: { fontSize: 11.5, fontWeight: '700', color: colors.muted },
  mineStatusOn: { color: colors.ink },
  mineText: { fontSize: 14, lineHeight: 21, color: colors.ink, marginTop: 8 },
  mineEdit: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: 10, borderWidth: 1, borderColor: colors.line2, borderRadius: 14, paddingHorizontal: 10, minHeight: 30 },
  mineEditTxt: { fontSize: 12.5, fontWeight: '700', color: colors.ink },
  mineLock: { fontSize: 11.5, color: colors.muted, marginTop: 10, lineHeight: 17 },
  mineChip: { borderRadius: 14, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line },
  mineChipTxt: { fontSize: 12.5, fontWeight: '700', color: colors.ink },
  mineBtns: { flexDirection: 'row', gap: 8, marginTop: 10 },
  mineBtn: { flex: 1, minHeight: 42, borderRadius: 14, borderWidth: 1, borderColor: colors.line2, alignItems: 'center', justifyContent: 'center' },
  mineBtnOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  mineBtnTxt: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  mineBtnTxtOn: { color: colors.bg },
  reply: { marginTop: 10, borderRadius: 14, padding: 12, backgroundColor: colors.panel2 },
  replyHead: { fontSize: 11.5, fontWeight: '800', color: colors.mid, marginBottom: 4 },
  replyTxt: { fontSize: 13.5, lineHeight: 20, color: colors.ink },
  body: { paddingHorizontal: 20, paddingBottom: 48 },
  lead: { fontSize: 13.5, color: colors.mid, lineHeight: 21, marginTop: 4 },
  label: { fontSize: 12, fontWeight: '700', color: colors.muted, marginTop: 22, marginBottom: 10 },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kind: {
    width: '48.5%', borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14,
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line,
  },
  kindOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  kindTxt: { fontSize: 14, fontWeight: '700', color: colors.ink },
  kindTxtOn: { color: colors.onAccent },
  kindHint: { fontSize: 11, color: colors.muted, marginTop: 2 },
  kindHintOn: { color: colors.onAccent, opacity: 0.75 },
  input: {
    minHeight: 140, borderRadius: 18, padding: 14, fontSize: 15, lineHeight: 22, color: colors.ink,
    backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line,
  },
  count: { fontSize: 11, color: colors.muted, textAlign: 'right', marginTop: 6 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  thumbWrap: { position: 'relative' },
  thumb: { width: 76, height: 76, borderRadius: 14, backgroundColor: colors.panel2 },
  add: { alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 1, borderColor: colors.line, borderStyle: 'dashed' },
  addTxt: { fontSize: 11, color: colors.mid },
  remove: {
    position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11,
    alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mediaDim,
  },
  note: { fontSize: 11.5, color: colors.muted, lineHeight: 18, marginTop: 14 },
  send: { marginTop: 24 },
}));
