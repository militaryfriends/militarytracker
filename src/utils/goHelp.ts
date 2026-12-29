import type { useRouter } from 'expo-router';

/**
 * 도와주는 화면으로 : 탭이면 위에 쌓인 화면(구독 · 설정)을 걷고 가고, 그 밖은 위에 얹어 뒤로 돌아올 수 있게.
 * path = 지금 화면. 이미 탭 안이면 걷을 것이 없어 dismissTo 는 아무 데도 안 간다(12/29 눌러 보고 찾음)
 */
export const goHelp = (router: Pick<ReturnType<typeof useRouter>, 'dismissTo' | 'navigate' | 'push'>, to: string, path: string): void => {
  if (!to.startsWith('/tabs/')) router.push(to as never);
  else if (path.startsWith('/tabs/')) router.navigate(to as never);
  else router.dismissTo(to as never);
};
