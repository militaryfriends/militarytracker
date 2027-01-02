/* i18n-skip-file */
/** 시험에서 영상이 올라온 종목을 정한다(앱은 stores/mediaStore.ts 가 버킷 목록으로) */
import { setAutoVideos } from '../../data/exercises';
export const autoOn = (ids: readonly string[]): void => setAutoVideos((id) => ids.includes(id));
