/**
 * 다른 앱 기록 가져오기(2027-01-02, 회원 의견 "플랜핏 기록을 연동하고 싶어요" · 대표 "일일이 캡처해서 올리지 않게").
 * 국내 앱은 기록을 내보내는 길도, 다른 앱이 읽어 갈 길도 없다. 그래서 세 갈래다.
 *   1) 기록 화면을 내리며 녹화한 영상 하나(캡처 여러 장도) : 폰이 겹치지 않는 화면만 골라 보내고, AI 는 적힌 글자를 옮긴다
 *   2) CSV 파일(Hevy · Strong · FitNotes 처럼 내보내기가 있는 앱)   3) 메모장에 적어 둔 글
 * 읽은 것은 바로 넣지 않는다. 날마다 보고, 고치고, 뺄 수 있다. 이미 있는 날은 빼 둔다. 넣은 뒤에도 한꺼번에 되돌릴 수 있다.
 * 읽기 utils/importText · screenReader · importLog, 넣기 services/importLogs.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, StyleSheet, TextInput, View } from 'react-native';
import { usePreventRemove, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { Body, Card, EmptyState, GhostBtn, PrimaryBtn, Screen, SectionLabel, TopBar, useSafeBack } from '../../src/components/ui';
import { DayForm } from '../../src/components/history/DayForm';
import { useImportPicker } from '../../src/components/import/ImportPicker';
import { DayPick } from '../../src/components/history/DayPick';
import { ExercisePicker } from '../../src/components/SessionPlayer';
import { colors, themed, useThemeMode } from '../../src/theme';
import { CheckBox, haptic, PressableScale, PRESS_SCALE, Segmented } from '../../src/ui';
import { exById } from '../../src/data/exercises';
import { useToday } from '../../src/hooks/useToday';
import { useAppStore } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { useAppLocked } from '../../src/stores/lockStore';
import { usePopup } from '../../src/stores/popupStore';
import { askScreensConsent, bodyDays, importNotes, logsBetween, noteImport, readScreens, saveBodies, saveImport, ScreensFull, screensOn, undoImport, type ImportNote, type ScreensOn } from '../../src/services/importLogs';
import { already, bodiesOf, cardioLine, draftOf, draftTitle, joinScreens, knownEx, loadedNames, logsOf, matchEx, ready, setsIn, unitIn, type DayDraft, type PhotoDay } from '../../src/utils/importLog';
import { readCsv, readText, shift, type RawDay, type RawImport } from '../../src/utils/importText';
import { hasAny, type OwnDraft } from '../../src/utils/ownRoutine';
import { routineFrom } from '../../src/utils/routineFrom';
import { loadOwnDraft, saveOwnDraft } from '../../src/services/ownDraft';
import { screenReader, type ReaderState } from '../../src/utils/screenReader';
import { shotAt } from '../../src/utils/shotAt';
import { hasNativePart } from '../../src/utils/nativeBuild';
import { fmtDateKo, fmtSets } from '../../src/utils/stats';
import { localDate } from '../../src/services/workoutService';
import { showAlert } from '../../src/utils/alert';
import { fmtDate, t, tr } from '../../src/i18n';
import type { WorkoutLog } from '../../src/types';

type NewLog = Omit<WorkoutLog, 'id'>;
interface Got { days: RawDay[]; unit: RawImport['unit']; skipped: string[]; failed: number; cut: boolean; note?: string; /** 못 읽은 줄이 많으면 AI 로 다시 읽을 글 */ text?: string; /** 읽은 그대로 — '3일 전'이 적힌 기록은 찍은 날을 바꾸면 다시 잇는다 */ raw?: { screens: (PhotoDay[] | null)[]; shot: number } }
type Stage = 'pick' | 'text' | 'read' | 'check' | 'done';
const SHOW = 30;
const NONE: ReadonlySet<string> = new Set();
/** 반년이 넘은 날은 해도 적는다 — 몇 년 치를 한 번에 옮겨 온다 */
const day = (d: string, today: string): string => (d >= shift(today, -180) ? fmtDateKo(d) : fmtDate(new Date(`${d}T00:00:00`), { year: 'numeric', month: 'short', day: 'numeric', weekday: 'short' }));

export default function ImportScreen() {
  useThemeMode();
  const router = useRouter();
  const back = useSafeBack('/history');
  const today = useToday();
  const uid = useAuthStore((x) => x.user?.uid);
  const picker = useImportPicker();
  const [stage, setStage] = useState<Stage>('pick');
  const [ai, setAi] = useState<ScreensOn>({ on: false, iosVideo: false });
  const [text, setText] = useState('');
  const [reading, setReading] = useState<ReaderState | null>(null);
  const [got, setGot] = useState<Got | null>(null);
  const [saved, setSaved] = useState<ImportNote | null>(null);
  const [notes, setNotes] = useState<ImportNote[]>([]);
  /** 방금 가져온 운동에서 찾은 루틴 */
  const [found, setFound] = useState<OwnDraft | null>(null);
  const [editing, setEditing] = useState(false);
  const closeEdit = useRef<(() => void) | null>(null);
  const reader = useRef<ReturnType<typeof screenReader> | null>(null);
  const free = useRef(false);

  useEffect(() => {
    if (!uid) return;
    let on = true;
    void screensOn().then((x) => { if (on) setAi(x); });
    void importNotes(uid).then((x) => { if (on) setNotes(x); });
    return () => { on = false; const r = reader.current; reader.current = null; r?.stop(); };
  }, [uid]);

  // 아이폰 1.1.5 까지의 빌드는 '비디오 찍기'를 누르면 마이크 설명 글이 없어 앱이 꺼진다 — 그 글이 든 빌드거나 서버 스위치를 켰을 때만 영상을 고르게 한다
  const video = Platform.OS !== 'ios' || hasNativePart('webVideo') || ai.iosVideo;
  const canScreens = ai.on && picker.available;

  // 읽는 중 · 확인하는 중에 뒤로 가면 한 번 묻는다. 하루를 고치는 중이면 고치기만 닫는다
  const release = usePreventRemove(stage === 'read' || stage === 'check' || stage === 'text', ({ repeat }) => {
    if (free.current || !useAuthStore.getState().user) { repeat(); return; }
    if (editing) { closeEdit.current?.(); return; }
    if (stage === 'text' && !text.trim()) { setStage('pick'); return; }
    showAlert('그만둘까요?', '아직 넣지 않아서 읽은 기록이 사라져요.', [
      { text: '계속하기', style: 'cancel' },
      { text: '그만두기', style: 'destructive', onPress: () => { const r = reader.current; reader.current = null; r?.stop(); setGot(null); setReading(null); setStage('pick'); } },
    ]);
  });

  const check = (g: Got) => { setGot(g); setReading(null); setStage('check'); haptic.success(); };
  const nothing = (why: string) => { setReading(null); setStage('pick'); haptic.warn(); showAlert('운동 기록을 찾지 못했어요', why); };

  async function pickScreens() {
    if (!(await askScreensConsent())) return;
    const r = screenReader({ read: (photos) => readScreens(photos), isFull: (e) => e instanceof ScreensFull, onChange: (x) => { if (reader.current === r) setReading(x); } });
    reader.current = r;
    const done = await picker.screens({ video, onScreen: (x) => r.add(x) });
    if (reader.current !== r) return;
    if (!done) { r.stop(); return; }
    if (!done.n) { r.stop(); setStage('pick'); if (done.failed) showAlert('파일을 열지 못했어요', video ? '다른 영상이나 캡처로 다시 해 주세요.' : '다른 캡처로 다시 해 주세요.'); return; }
    setStage('read');
    const out = await r.end();
    if (reader.current !== r || !useAuthStore.getState().user) return;
    const shot = shotAt(done.files, Date.now());
    const days = joinScreens(out.screens, today, shot);
    if (!days.length) { nothing(out.full instanceof Error ? out.full.message : out.failed ? t('화면을 읽는 서버에 닿지 못했어요. 잠시 후 다시 해 주세요.') : t('날짜 · 종목 · 세트가 보이는 기록 화면이 나오게 다시 찍어 주세요.')); return; }
    check({ days, unit: unitIn(out.screens) && 'kg', skipped: [], failed: out.failed, cut: done.cut, raw: { screens: out.screens, shot }, ...(out.full instanceof Error ? { note: out.full.message } : {}) });
  }
  async function pickFile() {
    const x = await picker.file();
    if (x === null) return;
    const r = x ? readCsv(x, today) ?? readText(x, today, knownEx) : null;
    if (!r?.days.length) { nothing(x ? t('날짜와 종목 이름이 있는 CSV 파일인지 확인해 주세요.') : t('파일을 열지 못했어요. 다른 파일로 다시 해 주세요.')); return; }
    check({ ...r, failed: 0, cut: false });
  }
  async function readMemo(byAi: boolean) {
    const body = text.trim() || got?.text || '';
    if (!body) return;
    if (!byAi) {
      const r = readText(body, today, knownEx);
      if (r.days.length) { check({ ...r, unit: r.unit ?? 'kg', failed: 0, cut: false, text: body }); return; }
      if (!canScreens) { nothing(t('이렇게 적어 주세요.\n12/28 벤치프레스 60kg 10회 3세트')); return; }
    }
    if (!(await askScreensConsent())) return;
    setReading(null); setStage('read');
    // 긴 메모는 날짜 앞에서 나눠 보낸다
    const parts = body.split(/\n(?=\s*\S*\d{1,2}\s*[./월-]\s*\d{1,2})/).reduce<string[]>((a, x) => { const l = a[a.length - 1]; if (l !== undefined && l.length + x.length < 2500) a[a.length - 1] = `${l}\n${x}`; else a.push(x.slice(0, 5900)); return a; }, []).slice(0, 40);
    const r = screenReader({ read: ([x]) => readScreens([], x), isFull: (e) => e instanceof ScreensFull, onChange: (x) => { if (reader.current === r) setReading(x); }, per: 1 });
    reader.current = r;
    parts.forEach((x) => r.add(x));
    const out = await r.end();
    if (reader.current !== r || !useAuthStore.getState().user) return;
    const days = joinScreens(out.screens, today);
    if (!days.length) { nothing(out.full instanceof Error ? out.full.message : t('날짜 · 종목 · 무게 · 횟수가 적힌 글인지 확인해 주세요.')); return; }
    check({ days, unit: unitIn(out.screens) && 'kg', skipped: [], failed: 0, cut: false });
  }

  function askUndo(n: ImportNote) {
    if (!uid) return;
    showAlert('가져온 기록을 모두 지울까요?', t('{at}에 가져온 {n}일치가 지워져요. 앱에서 직접 한 운동은 그대로 남아요.', { at: fmtDateKo(n.at.slice(0, 10)), n: n.days }), [
      { text: '취소', style: 'cancel' },
      { text: '지우기', style: 'destructive', onPress: () => {
        undoImport(uid, n.imp).then((k) => { setNotes((l) => l.filter((x) => x.imp !== n.imp)); setSaved(null); setStage('pick'); haptic.success(); showAlert('지웠어요', [k.logs ? t('가져온 운동 {n}건을 지웠어요.', { n: k.logs }) : '', k.bodies ? t('가져온 몸무게 {n}개를 지웠어요.', { n: k.bodies }) : ''].filter(Boolean).join('\n') || t('이미 지운 기록이에요.')); })
          .catch(() => showAlert('지우지 못했어요', '인터넷 연결을 확인한 뒤 다시 시도해 주세요.'));
      } },
    ]);
  }

  /** 바로 바꾸지 않는다 — '루틴 직접 만들기' 에 채워 두고 거기서 보고 고친 뒤 쓴다 */
  async function makeRoutine(d: OwnDraft) {
    if (!uid) return;
    const go = () => { void saveOwnDraft(uid, d).then(() => router.push('/routine/new' as never)); };
    const had = await loadOwnDraft(uid);
    if (!had || !hasAny(had)) { go(); return; }
    showAlert('만들던 루틴이 있어요', '가져온 운동으로 바꾸면 만들던 루틴은 사라져요.', [{ text: '취소', style: 'cancel' }, { text: '바꾸기', style: 'destructive', onPress: go }]);
  }

  if (!uid) {
    return <Screen><TopBar title="다른 앱 기록 가져오기" onBack={back} /><Body><EmptyState text="가입하면 쓰던 기록을 옮겨 올 수 있어요." cta="가입하기" onCta={() => router.push('/auth/signup')} /></Body></Screen>;
  }

  if (stage === 'check' && got) {
    return (
      <Check got={got} uid={uid} today={today} onBack={back} onEdit={(close) => { closeEdit.current = close; setEditing(!!close); }}
        again={got.text && canScreens && got.skipped.length ? () => { void readMemo(true); } : undefined}
        onDone={(n, logs) => { setFound(routineFrom(logs)); setSaved(n); setNotes((l) => [n, ...l]); setStage('done'); haptic.success(); }} />
    );
  }
  if (stage === 'done' && saved) {
    return (
      <Screen>
        <TopBar title="다른 앱 기록 가져오기" onBack={back} />
        <Body>
          <View style={s.end}>
            <Ionicons name="checkmark-circle" size={54} color={colors.ink} />
            <Text style={s.endT}>{t('{n}일치 기록을 넣었어요', { n: saved.days })}</Text>
            <Text style={s.endS}>{saved.from === saved.to ? day(saved.from, today) : `${day(saved.from, today)} ~ ${day(saved.to, today)}`}</Text>
            <Text style={s.endS}>이제 운동할 때 지난번에 든 무게가 바로 보여요.</Text>
          </View>
          {found ? <GhostBtn label="가져온 운동으로 내 루틴 만들기" onPress={() => { void makeRoutine(found); }} style={{ marginBottom: 10 }} /> : null}
          <PrimaryBtn label="내 기록 보기" onPress={() => { free.current = true; release(); router.dismissTo(`/history?d=${saved.to}` as never); }} />
          <PressableScale style={s.undo} onPress={() => askUndo(saved)} accessibilityRole="button"><Text style={s.undoTxt}>방금 가져온 것 모두 되돌리기</Text></PressableScale>
        </Body>
      </Screen>
    );
  }
  if (stage === 'read' || picker.at !== null) {
    return (
      <Screen>
        <TopBar title="다른 앱 기록 가져오기" onBack={back} />
        <Body style={s.mid}>
          <ActivityIndicator size="large" color={colors.ink} />
          <Text style={s.endT}>{picker.at !== null && !reading?.done ? '화면을 고르는 중이에요' : '적힌 기록을 옮기는 중이에요'}</Text>
          <Text style={s.endS}>{reading?.total ? t('{total}장 가운데 {done}장을 읽었어요', { total: reading.total, done: reading.done }) : t('화면을 닫지 말고 잠시만 기다려 주세요.')}</Text>
          {reading?.days ? <Text style={s.found}>{t('지금까지 {n}일', { n: reading.days })}</Text> : null}
        </Body>
        {picker.element}
      </Screen>
    );
  }
  if (stage === 'text') {
    return (
      <Screen>
        <TopBar title="글로 가져오기" onBack={back} />
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Body>
            <Text style={s.lead}>메모장 · 카톡에 적어 둔 운동을 그대로 붙여 넣어 주세요.</Text>
            <TextInput value={text} onChangeText={setText} style={s.memo} multiline textAlignVertical="top" autoFocus
              placeholder={t('12/28 가슴\n벤치프레스 60kg 10회 3세트\n인클라인 덤벨프레스 22x12, 22x10\n\n12/30 등\n랫풀다운 50kg 12회 4세트')} placeholderTextColor={colors.placeholder} accessibilityLabel={t('운동 기록 글')} />
            <PrimaryBtn label="읽기" onPress={() => { void readMemo(false); }} disabled={!text.trim()} />
          </Body>
        </KeyboardAvoidingView>
      </Screen>
    );
  }

  const last = notes[0];
  return (
    <Screen>
      <TopBar title="다른 앱 기록 가져오기" onBack={back} />
      <Body>
        <Text style={s.lead}>다른 앱이나 메모장에 적어 둔 운동과 몸무게를 옮겨 와요. 넣기 전에 하나씩 보고 고칠 수 있어요.</Text>
        {canScreens ? (
          <Card>
            <Text style={s.cardT}>{video ? '화면 녹화 하나로 옮기기' : '캡처로 옮기기'}</Text>
            <Text style={s.cardS}>플랜핏 · 번핏처럼 파일로 내보낼 수 없는 앱은 이 방법이 가장 빨라요.</Text>
            {(video ? ['쓰던 앱에서 날짜와 세트가 보이는 기록 화면을 열어요.', '폰의 화면 녹화를 켜고 기록을 천천히 내려요. 날마다 눌러야 보이는 앱이면 하나씩 눌러 보여 주세요.', '여기로 돌아와 그 영상을 골라요.']
              : ['쓰던 앱에서 날짜와 세트가 보이는 기록 화면을 열어요.', '기록을 내리면서 캡처해요. 조금씩 겹쳐도 괜찮아요.', '여기로 돌아와 캡처를 한꺼번에 골라요.']).map((x, i) => (
              <View key={x} style={s.step}>
                <Text noTr style={s.stepN}>{i + 1}</Text>
                <Text style={s.stepT}>{x}</Text>
              </View>
            ))}
            <PrimaryBtn label={video ? '영상 · 캡처 고르기' : '캡처 고르기'} onPress={() => { void pickScreens(); }} style={{ marginTop: 14 }} />
            <Text style={s.fine}>{video ? '영상은 폰 밖으로 나가지 않아요. 골라낸 화면만 보내고 저장하지 않아요.' : '고른 캡처는 글자를 옮기는 데에만 쓰고 저장하지 않아요.'}</Text>
          </Card>
        ) : null}
        <Card style={s.list}>
          {picker.available ? <Way icon="document-text-outline" title="CSV 파일" sub="Hevy · Strong · FitNotes는 설정에서 기록을 CSV로 내보낼 수 있어요." onPress={() => { void pickFile(); }} /> : null}
          {picker.available ? <View style={s.line} /> : null}
          <Way icon="clipboard-outline" title="글 붙여넣기" sub="메모장 · 카톡에 적어 둔 운동을 그대로 붙여 넣어요." onPress={() => setStage('text')} />
          <View style={s.line} />
          <Way icon="create-outline" title="직접 적기" sub="지난 운동 하나를 날짜를 골라 적어요." onPress={() => router.push('/history/add' as never)} />
        </Card>
        {last ? (
          <PressableScale style={s.undo} onPress={() => askUndo(last)} accessibilityRole="button">
            <Text style={s.undoTxt}>{t('{at}에 가져온 {n}일치 되돌리기', { at: fmtDateKo(last.at.slice(0, 10)), n: last.days })}</Text>
          </PressableScale>
        ) : null}
      </Body>
      {picker.element}
    </Screen>
  );
}

function Way({ icon, title, sub, onPress }: { icon: 'document-text-outline' | 'clipboard-outline' | 'create-outline'; title: string; sub: string; onPress: () => void }) {
  useThemeMode();
  return (
    <PressableScale scaleTo={PRESS_SCALE.card} style={s.way} onPress={onPress} accessibilityRole="button">
      <Ionicons name={icon} size={22} color={colors.mid} />
      <View style={{ flex: 1 }}>
        <Text style={s.wayT}>{title}</Text>
        <Text style={s.wayS}>{sub}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </PressableScale>
  );
}

/** 넣기 전 확인 — 종목 이름, 날마다의 기록. 날을 누르면 펼쳐지고 거기서 고친다 */
function Check({ got, uid, today, onBack, onEdit, again, onDone }: {
  got: Got; uid: string; today: string; onBack: () => void; onEdit: (close: (() => void) | null) => void; again?: () => void; onDone: (n: ImportNote, logs: WorkoutLog[]) => void;
}) {
  useThemeMode();
  const insets = useSafeAreaInsets();
  const device = useAppStore((x) => x.logs);
  const env = useAppStore((x) => x.profile?.env ?? 'gym');
  const locked = useAppLocked();
  const [unit, setUnit] = useState<'kg' | 'lb'>(got.unit ?? 'kg');
  /** 회원이 고른 종목 — '' 는 빼기 */
  const [names, setNames] = useState<Record<string, string>>({});
  const [edits, setEdits] = useState<Record<number, DayDraft>>({});
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [open, setOpen] = useState<number | null>(null);
  const [edit, setEdit] = useState<{ i: number; d: DayDraft } | null>(null);
  const [choose, setChoose] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [lines, setLines] = useState(false);
  const [have, setHave] = useState<readonly WorkoutLog[] | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [left, setLeft] = useState<{ imp: string; logs: NewLog[]; done: WorkoutLog[]; bodies: { date: string }[] } | null>(null);
  usePopup(choose !== null && !locked);

  /** 화면을 찍은 날 — '3일 전'처럼 적힌 기록이 있을 때만 묻는다 */
  const [shot, setShot] = useState<number | null>(null);
  const [shotOpen, setShotOpen] = useState(false);
  const source = useMemo(() => (shot !== null && got.raw ? joinScreens(got.raw.screens, today, shot) : got.days), [got, shot, today]);
  const spoken = !!got.raw && source.some((d) => d.rel);
  const shotDay = localDate(new Date(shot ?? got.raw?.shot ?? Date.now()));

  /** 같은 이름이라도 무게가 적혀 있으면 다른 종목이다 — 'Squat 200lb' */
  const loaded = useMemo(() => loadedNames(got.days), [got]);
  const list = useMemo(() => [...new Set(got.days.flatMap((d) => d.exs.map((x) => x.name)))].map((name) => ({ name, m: matchEx(name, loaded.has(name)) })), [got, loaded]);
  const ask = list.filter((x) => x.m.how === 'near' || x.m.how === 'none');
  // 시간이 안 적힌 유산소는 옮길 것이 없다
  const cardio = [...new Set(source.flatMap((d) => d.exs).filter((x) => matchEx(x.name).how === 'cardio' && !x.sets.some((v) => v.s)).map((x) => x.name))];
  const idOf = (name: string): string | null => (name in names ? names[name] || null : matchEx(name, loaded.has(name)).id);
  const days = useMemo(() => source.map((d, i) => ({ i, d: edits[i] ?? draftOf(d, idOf, unit === 'lb' && got.unit !== 'kg') }))
    .filter(({ i, d }) => d.exs.length > 0 || !!d.cardio?.length || i in edits)
    .sort((a, b) => (a.d.date === b.d.date ? a.i - b.i : !a.d.date ? -1 : !b.d.date ? 1 : a.d.date < b.d.date ? 1 : -1)), [got, source, edits, names, unit]); // eslint-disable-line react-hooks/exhaustive-deps

  // 이미 있는 날 — 서버에 묻고, 못 물으면 기기에 있는 것으로
  const span = useMemo(() => { const x = days.flatMap(({ d }) => d.date ?? []).sort(); return x.length ? `${x[0]}|${x[x.length - 1]}` : ''; }, [days]);
  useEffect(() => {
    if (!span) { setHave(useAppStore.getState().logs); return; }
    let on = true;
    const [a, b] = span.split('|');
    logsBetween(uid, a, b).then((x) => { if (on) setHave([...x, ...useAppStore.getState().logs]); }, () => { if (on) setHave(useAppStore.getState().logs); });
    return () => { on = false; };
  }, [span, uid]);
  const rows = useMemo(() => days.map((x) => { const dup = have ? already(x.d, have) : null; return { ...x, dup, on: ready(x.d, today) && (picked[x.i] ?? !dup) }; }), [days, have, picked, today]);
  const on = rows.filter((x) => x.on);
  const work = useMemo(() => new Set((have ?? device).map((x) => x.date)), [have, device]);

  // 몸무게 — 같은 날 이미 적힌 것은 빼 둔다
  const weighed = useMemo(() => source.flatMap((d) => (d.bw && d.date ? d.date : [])).sort(), [source]);
  const bodySpan = weighed.length ? `${weighed[0]}|${weighed[weighed.length - 1]}` : '';
  const [bodyHad, setBodyHad] = useState<ReadonlySet<string> | null>(null);
  const [bodyOn, setBodyOn] = useState(true);
  const [bodyOpen, setBodyOpen] = useState(false);
  useEffect(() => {
    if (!bodySpan) return;
    let live = true;
    const [a, b] = bodySpan.split('|');
    bodyDays(uid, a, b).then((x) => { if (live) setBodyHad(x); }, () => { if (live) setBodyHad(new Set(useAppStore.getState().weights.map((w) => w.date))); });
    return () => { live = false; };
  }, [bodySpan, uid]);
  const bodies = useMemo(() => bodiesOf(source, { lb: unit === 'lb' && got.unit !== 'kg', today, had: bodyHad ?? NONE }), [source, unit, got, today, bodyHad]);
  const putBodies = bodyOn ? bodies.list : [];
  const putDays = new Set([...on.flatMap((x) => x.d.date ?? []), ...putBodies.map((x) => x.date)]).size;
  const wait = have === null || (!!bodySpan && bodyHad === null);

  const startEdit = (i: number, d: DayDraft) => { setEdit({ i, d }); onEdit(() => { setEdit(null); onEdit(null); }); };
  const stopEdit = () => { setEdit(null); onEdit(null); };

  async function save() {
    if (busy !== null) return;
    const used = new Set([...(have ?? []), ...device].map((x) => x.createdAt));
    const imp = left?.imp ?? `i${Date.now().toString(36)}`;
    const logs = left?.logs ?? [...on].sort((a, b) => (a.d.date! < b.d.date! ? -1 : 1)).flatMap((x) => logsOf(x.d, { uid, src: 'import', imp, used }));
    const weights = left ? left.bodies : putBodies;
    if (!logs.length && !weights.length) return;
    setBusy(0);
    try {
      // 몸무게 먼저 — 같은 자리에 놓이므로 중간에 끊겨 다시 눌러도 겹치지 않는다
      if (!left && putBodies.length) await saveBodies(uid, putBodies, imp);
      const r = await saveImport(uid, logs, setBusy);
      const done = [...(left?.done ?? []), ...r.saved];
      if (done.length || weights.length) {
        const dates = [...new Set([...done, ...weights].map((x) => x.date))].sort();
        const n: ImportNote = { imp, at: today, days: dates.length, from: dates[0], to: dates[dates.length - 1], ...(weights.length ? { bodies: weights.length } : {}) };
        await noteImport(uid, n);
        if (!r.left.length) { onDone(n, done); return; }
      }
      setLeft({ imp, logs: r.left, done, bodies: [...weights] });
      haptic.warn();
      showAlert('다 넣지 못했어요', t('{n}건이 남았어요. 인터넷 연결을 확인하고 이어서 넣어 주세요.', { n: r.left.length }));
    } catch (e) {
      console.warn('[import] weights', (e as { code?: string })?.code);
      haptic.warn();
      showAlert('넣지 못했어요', '인터넷 연결을 확인한 뒤 다시 시도해 주세요.');
    } finally { setBusy(null); }
  }

  if (edit) {
    return (
      <Screen>
        <TopBar title={edit.d.date ? day(edit.d.date, today) : t('날짜 고르기')} onBack={stopEdit} />
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Body><DayForm value={edit.d} onChange={(d) => setEdit({ i: edit.i, d })} today={today} work={work} place={draftTitle({ ...edit.d, title: '' })} /></Body>
          <View style={[s.foot, { paddingBottom: insets.bottom + 12 }]}>
            <PrimaryBtn label="고친 대로 두기" disabled={!ready(edit.d, today)} onPress={() => { setEdits((x) => ({ ...x, [edit.i]: edit.d })); setPicked((x) => ({ ...x, [edit.i]: true })); stopEdit(); }} />
          </View>
        </KeyboardAvoidingView>
      </Screen>
    );
  }

  const dups = rows.filter((x) => x.dup).length;
  const shown = all ? rows : rows.slice(0, SHOW);
  return (
    <Screen>
      <TopBar title="이대로 넣을까요?" onBack={onBack} />
      <Body>
        <Text style={s.lead}>{rows.length ? t('{n}일치를 읽었어요. 숫자가 다르면 날짜를 눌러 고칠 수 있어요.', { n: rows.length }) : t('몸무게 {n}일치를 읽었어요.', { n: bodies.list.length + bodies.skipped })}</Text>
        {[got.cut ? t('영상이 길어서 앞부분만 읽었어요. 나머지는 나눠서 한 번 더 가져와 주세요.') : '', got.note ?? '', got.failed && !got.note ? t('화면 {n}장은 읽지 못했어요. 빠진 날이 있으면 그 부분만 다시 가져와 주세요.', { n: got.failed }) : '',
          dups ? t('이미 적은 날 {n}개는 빼 두었어요.', { n: dups }) : '', cardio.length ? t('시간이 안 적힌 유산소({names})는 옮기지 못했어요.', { names: cardio.slice(0, 3).join(', ') }) : ''].filter(Boolean).map((x) => <Text noTr key={x} style={s.warn}>{x}</Text>)}

        {got.unit === null ? (
          <Card>
            <Text style={s.wayT}>무게 단위를 골라 주세요</Text>
            <Text style={[s.wayS, { marginBottom: 12 }]}>기록에 단위가 적혀 있지 않아요.</Text>
            <Segmented label={t('무게 단위')} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} value={unit} onChange={(v) => setUnit(v)} />
          </Card>
        ) : null}

        {spoken ? (
          <Card style={s.list}>
            <PressableScale scaleTo={PRESS_SCALE.card} style={s.way} onPress={() => setShotOpen((v) => !v)} disabled={!!left} accessibilityRole="button" accessibilityState={{ expanded: shotOpen }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text noTr style={s.wayT}>{t('화면을 찍은 날: {d}', { d: day(shotDay, today) })}</Text>
                <Text style={s.wayS}>'3일 전'처럼 적힌 날짜를 이날부터 셌어요. 다르면 바꿔 주세요.</Text>
              </View>
              <Ionicons name={shotOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
            </PressableScale>
            {shotOpen ? <DayPick value={shotDay} today={today} work={NONE} onPick={(d) => { const [y, m, n] = d.split('-').map(Number); setShot(new Date(y, m - 1, n, 12).getTime()); setShotOpen(false); setEdits({}); setPicked({}); setOpen(null); }} /> : null}
          </Card>
        ) : null}

        {ask.length ? (
          <>
            <SectionLabel>{t('종목 이름을 확인해 주세요 ({n})', { n: ask.length })}</SectionLabel>
            <Card style={s.list}>
              {ask.map(({ name, m }, k) => {
                const id = idOf(name);
                const e = id ? exById(id) : undefined;
                return (
                  <View key={name}>
                    {k ? <View style={s.line} /> : null}
                    <View style={s.name}>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text noTr style={s.raw}>{name}</Text>
                        <Text style={[s.wayT, !e && s.off]}>{e?.n ?? (name in names ? '빼고 넣어요' : '같은 종목을 못 찾았어요')}</Text>
                      </View>
                      {e ? <PressableScale style={s.small} onPress={() => setNames((x) => ({ ...x, [name]: '' }))} accessibilityRole="button" accessibilityLabel={t('{n} 빼기', { n: name })}><Text style={s.undoTxt}>빼기</Text></PressableScale> : null}
                      <PressableScale style={s.small} onPress={() => setChoose(name)} accessibilityRole="button" accessibilityLabel={`${name}, ${tr(m.id ? '바꾸기' : '고르기')}`}><Text style={s.link}>{e ? '바꾸기' : '고르기'}</Text></PressableScale>
                    </View>
                  </View>
                );
              })}
            </Card>
          </>
        ) : null}

        {rows.length ? <SectionLabel>{t('운동한 날 ({n})', { n: rows.length })}</SectionLabel> : null}
        {rows.length ? <Card style={s.list}>
          {shown.map(({ i, d, dup, on: sel }, k) => (
            <View key={i}>
              {k ? <View style={s.line} /> : null}
              <View style={s.dayRow}>
                <CheckBox checked={sel} disabled={!ready(d, today) || !!left} label={d.date ? day(d.date, today) : t('날짜 모름')} onChange={(v) => setPicked((x) => ({ ...x, [i]: v }))} />
                <PressableScale scaleTo={PRESS_SCALE.card} style={s.dayMain} onPress={() => (d.date ? setOpen(open === i ? null : i) : startEdit(i, d))} accessibilityRole="button" accessibilityState={{ expanded: open === i }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text noTr style={[s.wayT, !d.date && s.need]}>{d.date ? day(d.date, today) : t('날짜를 골라 주세요')}</Text>
                    <Text noTr style={s.wayS} numberOfLines={1}>{draftTitle(d)}</Text>
                    {dup ? <Text style={s.wayS}>{dup === 'same' ? '이미 있는 기록' : '그날 비슷한 기록이 있어요'}</Text> : null}
                  </View>
                  <Text style={s.cnt}>{d.exs.length ? t('{n}종목 · {m}세트', { n: d.exs.length, m: setsIn(d) }) : t('유산소 · {mins}분', { mins: (d.cardio ?? []).reduce((a, c) => a + c.min, 0) })}</Text>
                </PressableScale>
              </View>
              {open === i ? (
                <View style={s.more}>
                  {d.exs.map((x) => (
                    <View key={x.id} style={s.exRow}>
                      <Text style={s.exN}>{exById(x.id)?.n ?? x.id}</Text>
                      <Text style={s.exS}>{x.sets.length ? fmtSets(x.id, x.sets) : t('{sets}세트', { sets: x.count ?? 0 })}</Text>
                    </View>
                  ))}
                  {(d.cardio ?? []).map((c, n) => (
                    <View key={`c${n}`} style={s.exRow}>
                      <Text noTr style={s.exN}>{cardioLine(c)}</Text>
                      <Text style={s.exS}>{t('유산소 · {mins}분', { mins: c.min })}</Text>
                    </View>
                  ))}
                  <PressableScale style={[s.small, { paddingHorizontal: 0, alignSelf: 'flex-start' }]} onPress={() => startEdit(i, d)} disabled={!!left} accessibilityRole="button"><Text style={s.link}>이날 고치기 ›</Text></PressableScale>
                </View>
              ) : null}
            </View>
          ))}
          {rows.length > SHOW && !all ? <PressableScale style={s.moreBtn} onPress={() => setAll(true)} accessibilityRole="button"><Text style={s.link}>{t('나머지 {n}일 보기', { n: rows.length - SHOW })}</Text></PressableScale> : null}
        </Card> : null}

        {bodies.list.length || bodies.skipped ? (
          <>
            <SectionLabel>{t('몸무게 ({n})', { n: bodies.list.length })}</SectionLabel>
            <Card style={s.list}>
              <View style={s.dayRow}>
                <CheckBox checked={bodyOn && bodies.list.length > 0} disabled={!bodies.list.length || !!left} label={t('몸무게도 넣기')} onChange={setBodyOn} />
                <PressableScale scaleTo={PRESS_SCALE.card} style={s.dayMain} onPress={() => setBodyOpen((v) => !v)} disabled={!bodies.list.length} accessibilityRole="button" accessibilityState={{ expanded: bodyOpen }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.wayT}>몸무게도 넣기</Text>
                    {bodies.skipped ? <Text style={s.wayS}>{t('이미 적은 날 {n}개는 빼 두었어요.', { n: bodies.skipped })}</Text> : null}
                  </View>
                  {bodies.list.length ? <Text noTr style={s.cnt}>{`${bodies.list[bodies.list.length - 1].kg} → ${bodies.list[0].kg}kg`}</Text> : null}
                </PressableScale>
              </View>
              {bodyOpen ? (
                <View style={s.more}>
                  {bodies.list.slice(0, 60).map((x) => (
                    <View key={x.date} style={s.exRow}>
                      <Text noTr style={s.exN}>{day(x.date, today)}</Text>
                      <Text noTr style={s.exS}>{`${x.kg}kg`}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </Card>
          </>
        ) : null}

        {got.skipped.length ? (
          <Card style={s.list}>
            <PressableScale scaleTo={PRESS_SCALE.card} style={s.way} onPress={() => setLines((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: lines }}>
              <Text style={[s.wayT, { flex: 1 }]}>{t('읽지 못한 줄 {n}개', { n: got.skipped.length })}</Text>
              <Ionicons name={lines ? 'chevron-up' : 'chevron-down'} size={16} color={colors.muted} />
            </PressableScale>
            {lines ? <Text noTr style={s.raws}>{got.skipped.slice(0, 40).join('\n')}</Text> : null}
            {again ? <GhostBtn label="AI로 다시 읽기" onPress={again} style={{ marginBottom: 14 }} /> : null}
          </Card>
        ) : null}
      </Body>
      <View style={[s.foot, { paddingBottom: insets.bottom + 12 }]}>
        <PrimaryBtn label={busy ? t('{n}건 넣는 중', { n: busy }) : left ? t('남은 {n}건 이어서 넣기', { n: left.logs.length }) : t('{n}일 넣기', { n: putDays })} onPress={() => { void save(); }} disabled={!left && (!putDays || wait)} loading={busy === 0} />
      </View>

      <Modal visible={choose !== null && !locked} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setChoose(null)}>
        {choose !== null ? (
          <ExercisePicker mode="add" currentId="" usedKey="" place={env} sub={t("'{n}'와 같은 종목을 골라 주세요.", { n: choose })} onClose={() => setChoose(null)}
            onPick={(id) => { setNames((x) => ({ ...x, [choose]: id })); setChoose(null); haptic.success(); }} />
        ) : null}
      </Modal>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  lead: { fontSize: 14.5, lineHeight: 21, color: colors.mid, marginHorizontal: 4, marginTop: 2, marginBottom: 14 },
  warn: { fontSize: 13, lineHeight: 19, color: colors.mid, marginHorizontal: 4, marginBottom: 8 },
  cardT: { fontSize: 18, fontWeight: '800', color: colors.ink },
  cardS: { fontSize: 13.5, lineHeight: 20, color: colors.mid, marginTop: 4, marginBottom: 12 },
  step: { flexDirection: 'row', gap: 10, paddingVertical: 6 },
  stepN: { width: 16, fontSize: 14, lineHeight: 21, fontWeight: '800', color: colors.muted },
  stepT: { flex: 1, fontSize: 14, lineHeight: 21, color: colors.ink },
  fine: { fontSize: 12.5, lineHeight: 18, color: colors.muted, textAlign: 'center', marginTop: 12 },
  list: { paddingVertical: 2, paddingHorizontal: 16 },
  line: { height: 1, backgroundColor: colors.line },
  way: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 12 },
  wayT: { fontSize: 15, fontWeight: '700', color: colors.ink },
  wayS: { fontSize: 12.5, lineHeight: 18, color: colors.muted, marginTop: 2 },
  off: { color: colors.muted },
  need: { color: colors.accent },
  undo: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  undoTxt: { fontSize: 13.5, fontWeight: '600', color: colors.mid },
  link: { fontSize: 13.5, fontWeight: '700', color: colors.ink },
  memo: { minHeight: 240, fontSize: 15, lineHeight: 22, color: colors.ink, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.panel, marginBottom: 14 },
  mid: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  end: { alignItems: 'center', gap: 8, paddingVertical: 36 },
  endT: { fontSize: 20, fontWeight: '800', color: colors.ink, textAlign: 'center', marginTop: 10 },
  endS: { fontSize: 14, lineHeight: 21, color: colors.mid, textAlign: 'center' },
  found: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: 6 },
  name: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 60, paddingVertical: 8 },
  raw: { fontSize: 12.5, color: colors.muted, marginBottom: 2 },
  small: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  dayRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dayMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, paddingVertical: 10 },
  cnt: { fontSize: 13, color: colors.mid, maxWidth: '42%', textAlign: 'right' },
  more: { paddingLeft: 38, paddingBottom: 6, gap: 8 },
  exRow: { flexDirection: 'row', gap: 12 },
  exN: { flex: 1, fontSize: 13.5, lineHeight: 19, color: colors.ink },
  exS: { maxWidth: '55%', fontSize: 13, lineHeight: 19, color: colors.mid, textAlign: 'right' },
  moreBtn: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderTopWidth: 1, borderTopColor: colors.line },
  raws: { fontSize: 12.5, lineHeight: 19, color: colors.mid, paddingBottom: 14 },
  foot: { paddingHorizontal: 20, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg },
}));
