/**
 * 의견 · 오류 보내기(12/14, 지인 테스트) — 내 몸 탭 오른쪽 위 말풍선 · 설정 맨 위에서 들어온다.
 * 종류 · 글 · 사진(최대 4장, 스크린샷 권장)을 보내면 관리자 탭 › 테스터 의견에 모인다. 앱 버전 · 코드 푸시 · 기기는 저절로 붙는다.
 */
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, haptic } from '../../src/ui';
import { Screen, TopBar, PrimaryBtn, useSafeBack } from '../../src/components/ui';
import { showAlert } from '../../src/utils/alert';
import { useAuthStore } from '../../src/stores/authStore';
import { usePhotoPicker } from '../../src/components/feedback/PhotoPicker';
import { pickFailText } from '../../src/components/feedback/shrink';
import {
  FEEDBACK_MAX_PHOTOS, FEEDBACK_MAX_TEXT, sendFeedback, type FeedbackKind,
} from '../../src/services/feedback';
import { t } from '../../src/i18n';

const KINDS: { value: FeedbackKind; label: string; hint: string }[] = [
  { value: 'bug', label: '오류', hint: '멈춤 · 잘못된 숫자 · 안 눌림' },
  { value: 'ux', label: '불편', hint: '찾기 어려움 · 헷갈리는 말' },
  { value: 'idea', label: '제안', hint: '있었으면 하는 기능' },
  { value: 'etc', label: '기타', hint: '그 밖의 이야기' },
];

export default function FeedbackScreen() {
  useThemeMode();
  const goBack = useSafeBack('/tabs/my');
  const { from } = useLocalSearchParams<{ from?: string }>();
  const user = useAuthStore((st) => st.user);
  const picker = usePhotoPicker();
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState<'pick' | 'send' | null>(null);

  const left = FEEDBACK_MAX_PHOTOS - photos.length;
  const canSend = text.trim().length >= 2 && !busy;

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
      await sendFeedback({ kind, text, photos, where: typeof from === 'string' ? from : '', name: user?.displayName ?? '' });
      haptic.success();
      showAlert('보냈어요', '고맙습니다. 확인하고 고쳐 둘게요.', [{ text: '확인', onPress: goBack }]);
      setText('');
      setPhotos([]);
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
            써 보면서 이상하거나 불편한 점을 알려 주세요. 화면을 찍은 사진(스크린샷)을 같이 보내 주시면 가장 빨리 고칠 수 있어요.
          </Text>

          <Text style={s.label}>어떤 내용인가요?</Text>
          <View style={s.kinds}>
            {KINDS.map((k) => {
              const on = kind === k.value;
              return (
                <PressableScale key={k.value} haptic="select" onPress={() => setKind(k.value)}
                  style={[s.kind, on && s.kindOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
                  <Text style={[s.kindTxt, on && s.kindTxtOn]}>{k.label}</Text>
                  <Text style={[s.kindHint, on && s.kindHintOn]} numberOfLines={1}>{k.hint}</Text>
                </PressableScale>
              );
            })}
          </View>

          <Text style={s.label}>무슨 일이 있었나요?</Text>
          <TextInput
            value={text}
            onChangeText={(v) => setText(v.slice(0, FEEDBACK_MAX_TEXT))}
            placeholder={t('예: 운동 끝내기를 눌렀는데 기록이 안 남았어요. 어디서 무엇을 눌렀는지 적어 주시면 좋아요.')}
            placeholderTextColor={colors.muted}
            multiline
            textAlignVertical="top"
            style={s.input}
            accessibilityLabel={t('무슨 일이 있었나요?')}
          />
          <Text style={s.count}>{text.length} / {FEEDBACK_MAX_TEXT}</Text>

          <Text style={s.label}>{t('사진 ({n}/{max})', { n: photos.length, max: FEEDBACK_MAX_PHOTOS })}</Text>
          {picker.available ? (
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
              {left > 0 ? (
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

          <Text style={s.note}>
            앱 버전 · 기기 종류 · 보낸 화면이 함께 전송돼요(문제를 다시 확인하려고). 보낸 내용은 운영자만 봅니다.
          </Text>

          <PrimaryBtn label={busy === 'send' ? '보내는 중…' : '보내기'} loading={busy === 'send'} disabled={!canSend} onPress={send} style={s.send} />
        </ScrollView>
      </KeyboardAvoidingView>
      {picker.element}
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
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
