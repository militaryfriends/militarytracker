/**
 * 홈 화면 위젯 넣는 방법(2027-01-01) — 위젯은 1.1.5 부터 있는데 앱 어디에도 말이 없었다. 폰의 위젯 목록을 뒤져 보지 않으면 있는 줄도 모른다.
 * 설정 › 화면, 오늘 탭 맨 아래(WidgetCard, 첫 운동을 끝낸 뒤)에서 들어온다. 위젯이 든 앱에서만 보인다(services/homeWidget hasHomeWidget).
 *
 * 단추 하나로 넣어 주는 것(안드로이드 requestPinAppWidget)은 새 빌드가 있어야 한다. 다음 빌드에서 넣으면 이 화면 위에 단추를 둔다.
 * 안드로이드는 홈 화면만 말한다 — 갤럭시 잠금 화면에는 다른 앱의 위젯을 넣을 수 없다.
 */
import { useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { Body, Screen, TopBar, useSafeBack } from '../../src/components/ui';
import { LineTabs } from '../../src/components/LineTabs';
import { colors, themed, useThemeMode } from '../../src/theme';
import { TYPE } from '../../src/ui';
import { useLang } from '../../src/i18n';

const WIDE = { ko: require('../../assets/widget/wide-ko.png'), en: require('../../assets/widget/wide-en.png') };

const ANDROID = [
  '홈 화면의 빈 곳을 길게 누르세요.',
  "아래에 나오는 '위젯'을 누르세요.",
  "목록에서 '밀리터리트래커'를 찾아 누르세요. 위쪽 검색 칸에 '밀리터리'라고 쓰시면 빨라요.",
  "마음에 드는 크기를 고르고 '추가'를 누르세요. '추가'가 없으면 위젯을 길게 눌러 홈 화면으로 끌어다 놓으세요.",
];
const IPHONE_HOME = [
  '홈 화면의 빈 곳을 길게 누르세요.',
  "왼쪽 위 '편집'을 누르고 '위젯 추가'를 누르세요. '편집'이 없으면 왼쪽 위 +를 누르세요.",
  "'밀리터리트래커'를 찾아 누르세요.",
  "옆으로 넘겨 크기를 고르고 '위젯 추가'를 누르세요.",
];
const IPHONE_LOCK = [
  "잠금 화면을 길게 누르고 '사용자화'를 누르세요.",
  "'잠금 화면'을 고르고 시계 아래 칸을 누르세요.",
  "'밀리터리트래커'를 찾아 마음에 드는 모양을 고르세요.",
  "오른쪽 위 '완료'를 누르세요.",
];

export default function WidgetGuideScreen() {
  useThemeMode();
  const goBack = useSafeBack('/profile/settings');
  const lang = useLang();
  const ios = Platform.OS === 'ios';
  const [where, setWhere] = useState<'home' | 'lock'>('home');
  const steps = !ios ? ANDROID : where === 'home' ? IPHONE_HOME : IPHONE_LOCK;
  return (
    <Screen>
      <TopBar title="홈 화면 위젯" onBack={goBack} />
      <Body>
        <Text style={s.lead}>앱을 열지 않아도 오늘 할 운동과 남은 칼로리가 보여요. 누르면 바로 그 화면이 열려요.</Text>
        <View style={s.pic}>
          <Image source={lang === 'ko' ? WIDE.ko : WIDE.en} style={s.img} resizeMode="contain" accessible={false} />
        </View>
        {ios ? (
          <LineTabs style={s.tabs} value={where} onChange={setWhere}
            options={[{ value: 'home', label: '홈 화면' }, { value: 'lock', label: '잠금 화면' }]} />
        ) : null}
        <View style={s.card}>
          {steps.map((x, i) => (
            <View key={x} style={[s.step, i > 0 && s.next]}>
              <View style={s.num}><Text style={s.numTxt} maxFontSizeMultiplier={1.2}>{i + 1}</Text></View>
              <Text style={s.txt}>{x}</Text>
            </View>
          ))}
        </View>
        <Text style={s.label}>안 될 때</Text>
        <View style={s.card}>
          {ios ? null : (
            <View style={s.help}>
              <Text style={s.q}>길게 눌러도 &apos;위젯&apos;이 안 나와요</Text>
              <Text style={s.a}>폰 설정 › 홈 화면에 &apos;배열 잠금&apos;이 켜져 있으면 꺼 주세요. 앱 아이콘이 없는 빈 곳을 누르셔야 해요.</Text>
            </View>
          )}
          <View style={[s.help, !ios && s.next]}>
            <Text style={s.q}>목록에 밀리터리트래커가 없어요</Text>
            <Text style={s.a}>앱을 한 번 열었다 닫고 다시 찾아 주세요. 그래도 없으면 폰을 껐다 켜 주세요.</Text>
          </View>
          <View style={[s.help, s.next]}>
            <Text style={s.q}>내용이 예전 것이에요</Text>
            <Text style={s.a}>앱을 한 번 열면 새로 그려져요.</Text>
          </View>
        </View>
      </Body>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  lead: { fontSize: 14, color: colors.mid, lineHeight: 21, marginTop: 4 },
  // 그림은 늘 어두운 카드다 — 어두운 모드에서도 가장자리가 보이게 밝은 판에 얹는다
  pic: { width: '100%', maxWidth: 440, alignSelf: 'center', aspectRatio: 672 / 320, marginTop: 16, borderRadius: 24, borderWidth: 1, borderColor: colors.line2, overflow: 'hidden' },
  // 크기를 바깥 칸에 맡긴다 — 그림에 바로 비율을 주면 파일의 원래 높이가 먼저 들어와 길쭉해진다
  img: { width: '100%', height: '100%' },
  tabs: { marginTop: 14 },
  card: { backgroundColor: colors.panel, borderRadius: 22, paddingHorizontal: 16, borderWidth: 1, borderColor: colors.line, marginTop: 14 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 14 },
  next: { borderTopWidth: 1, borderTopColor: colors.line },
  num: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  numTxt: { fontSize: 13, fontWeight: '700', color: colors.bg },
  txt: { flex: 1, fontSize: 14.5, color: colors.ink, lineHeight: 22 },
  label: { ...TYPE.label, color: colors.muted, marginTop: 24 },
  help: { paddingVertical: 14 },
  q: { fontSize: 14, fontWeight: '700', color: colors.ink },
  a: { fontSize: 13, color: colors.mid, lineHeight: 20, marginTop: 4 },
}));
