/**
 * 숫자 칸이 여러 개인 화면 — 키보드의 [다음]으로 옆 칸에 간다(12/25).
 * 안드로이드에서 완료 키는 키보드를 닫기만 해서, 나이 · 키 · 몸무게를 넣는 데 '적기 → 키보드 닫힘 → 다음 칸 누르기'를 되풀이했다.
 * 아이폰 숫자 키보드에는 완료 키가 없다 — returnKeyType 을 준 칸에만 리액트 네이티브가 키보드 위에 줄을 붙이는데, 글자를 안 주면
 * 한국어 폰에서도 영어('Next' · 'Done')로 나온다. 그래서 글자(inputAccessoryViewButtonLabel, 안드로이드는 무시)도 같이 준다.
 * 마지막 칸은 [완료]로 키보드만 내린다 — 저장 · 넘어가기까지 하면 잘못 눌렀을 때 되돌리기 어렵다.
 *
 *   const chain = useFieldChain();
 *   <TextInput {...chain(0)} … />  <TextInput {...chain(1)} … />  <TextInput {...chain(2, true)} … />
 *
 * 숫자 칸이 하나면 <TextInput {...doneKey()} … /> — 이것도 chain 도 없는 숫자 칸은 아이폰에서 키보드를 내릴 버튼이 없다.
 */
import { useRef } from 'react';
import type { TextInputInstance } from 'react-native';
import { t } from '../i18n';

export const doneKey = () => ({ returnKeyType: 'done' as const, inputAccessoryViewButtonLabel: t('완료') });

export function useFieldChain() {
  const refs = useRef<(TextInputInstance | null)[]>([]);
  return (i: number, last = false) => ({
    ref: (el: TextInputInstance | null) => { refs.current[i] = el; },
    returnKeyType: last ? ('done' as const) : ('next' as const),
    inputAccessoryViewButtonLabel: last ? t('완료') : t('다음'),
    submitBehavior: last ? ('blurAndSubmit' as const) : ('submit' as const),
    onSubmitEditing: last ? undefined : () => {
      // 접혀서 없는 칸은 건너뛴다
      const next = refs.current.find((el, j) => j > i && !!el);
      if (next) next.focus();
      else refs.current[i]?.blur();
    },
  });
}
