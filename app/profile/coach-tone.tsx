/**
 * 코치 말투(12/16) — 코치 탭 오른쪽 위 ⋯ › 코치 말투. 2×2 칸 + 미리보기(TonePicker). 기기에 저장, 다음 질문부터 그 말투.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { useThemeMode } from '../../src/theme';
import { Body, PrimaryBtn, Screen, TopBar, useSafeBack } from '../../src/components/ui';
import { TonePicker } from '../../src/components/TonePicker';
import { coachTone, setCoachTone } from '../../src/stores/coachTone';
import { haptic } from '../../src/ui';

export default function CoachToneScreen() {
  useThemeMode();
  const goBack = useSafeBack('/tabs/coach');
  const [tone, setTone] = useState(coachTone());
  return (
    <Screen>
      <TopBar title="코치 말투" onBack={goBack} />
      <Body>
        <View style={{ paddingTop: 8 }}>
          <TonePicker value={tone} onChange={setTone} />
        </View>
        <PrimaryBtn label="이 말투로 할게요" style={{ marginTop: 24 }} onPress={() => { setCoachTone(tone); haptic.success(); goBack(); }} />
      </Body>
    </Screen>
  );
}
