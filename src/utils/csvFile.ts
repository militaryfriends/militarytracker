/** CSV 파일 고르기 — 앱에는 파일 고르는 부품이 없어 웹에서만 된다(csvFile.web.ts). 앱에서는 붙여 넣는다 */
export const canPickCsv = false;
export function pickCsv(_onText: (text: string) => void, _onFail: () => void): void {}
