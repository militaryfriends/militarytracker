/**
 * 관리자 › 테스터 의견(12/14) — 의견 · 오류 보내기로 들어온 것을 한 화면에서 본다.
 * 위 칩으로 상태(새 의견 · 확인함 · 고침 · 전체)를 거르고, 카드를 누르면 사진 · 앱 정보 · 메모가 펼쳐진다.
 * 상태와 메모는 바로 저장된다(feedback/{id}.status · note). 답글(reply)은 보낸 사람에게 보인다(12/23). 관리자가 아니면 오늘 탭으로.
 */
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Image, Modal, RefreshControl, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Redirect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, PRESS_SCALE, haptic } from '../../src/ui';
import { Screen, TopBar, useSafeBack } from '../../src/components/ui';
import { showAlert } from '../../src/utils/alert';
import { useAuthStore } from '../../src/stores/authStore';
import { useAppLocked } from '../../src/stores/lockStore';
import {
  listFeedback, loadFeedbackPhotos, updateFeedback, type Feedback, type FeedbackStatus,
} from '../../src/services/feedback';
import { feedbackPushState, setFeedbackPush, type FeedbackPushState } from '../../src/services/feedbackPush';
import { webSwitch } from '../../src/ui/webSwitch';
import { fmtDate, t } from '../../src/i18n';

const KIND_LABEL: Record<string, string> = { bug: '오류', ux: '불편', idea: '제안', etc: '기타' };
const STATUS_LABEL: Record<FeedbackStatus, string> = { new: '새 의견', seen: '확인함', fixed: '고침' };
type Filter = FeedbackStatus | 'all';
const FILTERS: Filter[] = ['new', 'seen', 'fixed', 'all'];

export default function FeedbackAdmin() {
  const mode = useThemeMode();
  const goBack = useSafeBack('/tabs/admin');
  const locked = useAppLocked();
  const user = useAuthStore((st) => st.user);
  const [items, setItems] = useState<Feedback[] | null>(null);
  const [filter, setFilter] = useState<Filter>('new');
  const [open, setOpen] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [big, setBig] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await listFeedback());
    } catch {
      showAlert('불러오지 못했어요', '네트워크를 확인하고 아래로 당겨 다시 불러오세요.');
      setItems((v) => v ?? []);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (user && user.role !== 'admin') return <Redirect href="/tabs/home" />;

  const list = (items ?? []).filter((f) => filter === 'all' || (f.status ?? 'new') === filter);
  const count = (st: Filter) => (items ?? []).filter((f) => st === 'all' || (f.status ?? 'new') === st).length;

  function patch(id: string, p: Partial<Pick<Feedback, 'status' | 'note' | 'reply'>>) {
    setItems((v) => (v ?? []).map((f) => (f.id === id ? { ...f, ...p } : f)));
    updateFeedback(id, p).catch(() => showAlert('저장하지 못했어요', '네트워크를 확인하고 다시 해 주세요.'));
  }

  return (
    <Screen>
      <TopBar title="테스터 의견" meta={items ? t('{n}건', { n: items.length }) : undefined} onBack={goBack} />
      <PushRow />
      <View style={s.filters}>
        {FILTERS.map((f) => {
          const on = filter === f;
          return (
            <PressableScale key={f} haptic="select" onPress={() => setFilter(f)} style={[s.chip, on && s.chipOn]}
              accessibilityRole="tab" accessibilityState={{ selected: on }}>
              <Text style={[s.chipTxt, on && s.chipTxtOn]}>{f === 'all' ? t('전체') : t(STATUS_LABEL[f])} {count(f)}</Text>
            </PressableScale>
          );
        })}
      </View>
      <FlatList
        data={list}
        extraData={[mode, open]}
        keyExtractor={(f) => f.id}
        contentContainerStyle={s.listPad}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.mid} />}
        ListEmptyComponent={items ? <Text style={s.empty}>{loading ? '불러오는 중' : '이 상태의 의견이 없어요.'}</Text> : undefined}
        renderItem={({ item }) => (
          <Card f={item} open={open === item.id} onToggle={() => setOpen((o) => (o === item.id ? null : item.id))}
            onStatus={(st) => { haptic.select(); patch(item.id, { status: st }); }}
            onNote={(note) => patch(item.id, { note })} onPhoto={setBig}
            onReply={(reply) => { haptic.success(); patch(item.id, { reply, ...((item.status ?? 'new') === 'new' ? { status: 'seen' as const } : {}) }); }} />
        )}
      />
      <Modal visible={!!big && !locked} transparent animationType="fade" onRequestClose={() => setBig(null)}>
        <PressableScale style={s.bigWrap} onPress={() => setBig(null)} scaleTo={1} accessibilityRole="button" accessibilityLabel={t('닫기')}>
          {big ? <Image source={{ uri: big }} style={s.big} resizeMode="contain" /> : null}
        </PressableScale>
      </Modal>
    </Screen>
  );
}

/** 새 의견이 오면 이 폰에 알림(12/31) — 켤 때만 권한을 묻는다. 못 켜면 까닭을 말한다 */
function PushRow() {
  useThemeMode();
  const [st, setSt] = useState<FeedbackPushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { feedbackPushState().then(setSt).catch(() => setSt('off')); }, []);
  async function toggle(on: boolean) {
    if (busy) return;
    setBusy(true);
    const got = await setFeedbackPush(on).catch(() => 'failed' as const);
    setBusy(false);
    setSt(got === 'on' ? 'on' : 'off');
    if (got === 'on') { haptic.success(); return; }
    if (got === 'denied') showAlert('알림이 꺼져 있어요', '폰 설정에서 이 앱의 알림을 켠 뒤 다시 눌러 주세요.');
    else if (got === 'unsupported') showAlert('이 앱에서는 아직 못 켜요', '아이폰 앱에서 켤 수 있어요. 안드로이드는 다음 앱 버전부터 돼요.');
    else if (got === 'failed') showAlert('켜지 못했어요', '연결을 확인하고 다시 눌러 주세요.');
  }
  return (
    <View style={s.pushRow}>
      <View style={{ flex: 1 }}>
        <Text style={s.pushTitle}>새 의견 알림</Text>
        <Text style={s.pushSub}>회원이 의견을 보내면 이 폰에 바로 알려 드려요</Text>
      </View>
      <Switch value={st === 'on'} onValueChange={toggle} disabled={st === null || busy} accessibilityLabel={t('새 의견 알림')}
        trackColor={{ false: colors.panel3, true: colors.ink }}
        thumbColor={st === 'on' ? colors.bg : '#FFFFFF'}
        {...webSwitch(colors.bg)}
        ios_backgroundColor={colors.panel3} />
    </View>
  );
}

function Card({ f, open, onToggle, onStatus, onNote, onPhoto, onReply }: {
  f: Feedback; open: boolean; onToggle: () => void; onStatus: (s: FeedbackStatus) => void; onNote: (n: string) => void; onPhoto: (uri: string) => void;
  onReply: (r: string) => void;
}) {
  useThemeMode();
  const [photos, setPhotos] = useState<string[] | null>(null);
  const [note, setNote] = useState(f.note ?? '');
  const [reply, setReply] = useState(f.reply ?? '');
  useEffect(() => {
    if (!open || photos || !f.photos) return;
    loadFeedbackPhotos(f.id).then(setPhotos).catch(() => setPhotos([]));
  }, [open, photos, f.id, f.photos]);
  const st = f.status ?? 'new';
  const a = f.app ?? ({} as Feedback['app']);
  return (
    <PressableScale scaleTo={PRESS_SCALE.card} style={[s.card, st === 'new' && s.cardNew]} onPress={onToggle} accessibilityRole="button">
      <View style={s.cardHead}>
        <Text style={s.kind}>{t(KIND_LABEL[f.kind] ?? '기타')}</Text>
        <Text style={s.when}>{fmtDate(new Date(f.createdAt), { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</Text>
        {f.photos ? <View style={s.photoTag}><Ionicons name="image-outline" size={12} color={colors.mid} /><Text style={s.photoTagTxt}>{f.photos}</Text></View> : null}
        <View style={{ flex: 1 }} />
        <Text style={s.status}>{t(STATUS_LABEL[st])}</Text>
      </View>
      <Text style={s.text} numberOfLines={open ? undefined : 3}>{f.text}</Text>
      <Text style={s.who} numberOfLines={1}>{[f.name, f.email].filter(Boolean).join(' · ')}</Text>
      {open ? (
        <View>
          {f.photos ? (
            <View style={s.photos}>
              {(photos ?? []).map((p, i) => (
                <PressableScale key={i} onPress={() => onPhoto(p)} accessibilityRole="imagebutton">
                  <Image source={{ uri: p }} style={s.photo} />
                </PressableScale>
              ))}
              {!photos ? <Text style={s.meta}>사진 불러오는 중</Text> : null}
            </View>
          ) : null}
          <Text style={s.meta} selectable>
            {[a.platform, a.os, a.device, `v${a.version}`, a.update && t('코드 {u}', { u: a.update }), `rev ${a.nativeRev}`, f.where && t('화면 {w}', { w: f.where })]
              .filter(Boolean).join(' · ')}
          </Text>
          <View style={s.statusRow}>
            {(['new', 'seen', 'fixed'] as FeedbackStatus[]).map((x) => (
              <PressableScale key={x} haptic="select" onPress={() => onStatus(x)} style={[s.chip, st === x && s.chipOn]}>
                <Text style={[s.chipTxt, st === x && s.chipTxtOn]}>{t(STATUS_LABEL[x])}</Text>
              </PressableScale>
            ))}
          </View>
          {/* 답글(12/23) — 보낸 사람의 '내가 보낸 의견'에 그대로 보인다. 저장하면 새 의견은 '확인함'이 된다(그 뒤로는 보낸 사람이 글을 못 고친다) */}
          <Text style={s.replyLabel}>{f.reply ? t('보낸 사람에게 보이는 답글 · {d}', { d: f.repliedAt ? fmtDate(new Date(f.repliedAt), { month: 'numeric', day: 'numeric' }) : '' }) : '보낸 사람에게 보이는 답글'}</Text>
          <TextInput
            value={reply}
            onChangeText={(v) => setReply(v.slice(0, 3000))}
            placeholder={t('확인한 내용 · 어떻게 고칠지 · 언제쯤 반영되는지 길게 적어도 돼요')}
            placeholderTextColor={colors.muted}
            multiline
            textAlignVertical="top"
            style={s.reply}
          />
          <PressableScale style={[s.replyBtn, (!reply.trim() || reply.trim() === (f.reply ?? '')) && s.replyBtnOff]}
            disabled={!reply.trim() || reply.trim() === (f.reply ?? '')} onPress={() => onReply(reply)} accessibilityRole="button">
            <Text style={s.replyBtnTxt}>{st === 'new' ? '답글 보내고 확인함으로' : '답글 저장'}</Text>
          </PressableScale>
          <Text style={s.replyLabel}>관리자 메모</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            onEndEditing={() => { if (note !== (f.note ?? '')) onNote(note); }}
            onBlur={() => { if (note !== (f.note ?? '')) onNote(note); }}
            placeholder={t('메모 (무엇을 고쳤는지 · 다음 할 일)')}
            placeholderTextColor={colors.muted}
            multiline
            style={s.note}
          />
        </View>
      ) : null}
    </PressableScale>
  );
}

const s = themed(() => StyleSheet.create({
  replyLabel: { fontSize: 11.5, fontWeight: '700', color: colors.muted, marginTop: 14, marginBottom: 6 },
  reply: { minHeight: 110, borderRadius: 14, padding: 12, fontSize: 14, lineHeight: 21, color: colors.ink, backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line },
  replyBtn: { marginTop: 8, minHeight: 44, borderRadius: 14, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  replyBtnOff: { opacity: 0.35 },
  replyBtnTxt: { fontSize: 14, fontWeight: '800', color: colors.bg },
  pushRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 20, marginBottom: 12, paddingVertical: 12, paddingHorizontal: 16, borderRadius: 18, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line },
  pushTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  pushSub: { fontSize: 12, color: colors.muted, marginTop: 2, lineHeight: 17 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 20, paddingTop: 4, paddingBottom: 12 },
  chip: { borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: colors.panel, borderWidth: 1, borderColor: colors.line },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipTxt: { fontSize: 12.5, fontWeight: '700', color: colors.mid },
  chipTxtOn: { color: colors.onAccent },
  listPad: { paddingHorizontal: 20, paddingBottom: 60 },
  empty: { fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 40 },
  card: { backgroundColor: colors.panel, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: colors.line, marginBottom: 12 },
  cardNew: { borderColor: colors.ink },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kind: { fontSize: 12, fontWeight: '800', color: colors.ink },
  when: { fontSize: 11.5, color: colors.muted },
  photoTag: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  photoTagTxt: { fontSize: 11, color: colors.mid },
  status: { fontSize: 11.5, fontWeight: '700', color: colors.mid },
  text: { fontSize: 14, color: colors.ink, lineHeight: 21, marginTop: 8 },
  who: { fontSize: 11.5, color: colors.muted, marginTop: 8 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  photo: { width: 92, height: 92, borderRadius: 12, backgroundColor: colors.panel2 },
  meta: { fontSize: 11, color: colors.muted, lineHeight: 17, marginTop: 10 },
  statusRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  note: {
    marginTop: 12, minHeight: 60, borderRadius: 14, padding: 12, fontSize: 13.5, color: colors.ink,
    backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line,
  },
  bigWrap: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', alignItems: 'center', justifyContent: 'center' },
  big: { width: '100%', height: '100%' },
}));
