import type { useRouter } from 'expo-router';

/** 도와주는 화면으로 : 탭이면 위에 쌓인 화면(구독 · 설정)을 걷고 가고, 그 밖은 위에 얹어 뒤로 돌아올 수 있게 */
export const goHelp = (router: Pick<ReturnType<typeof useRouter>, 'dismissTo' | 'push'>, to: string): void =>
  (to.startsWith('/tabs/') ? router.dismissTo(to as never) : router.push(to as never));
