import ActivityKit
import Foundation

/// 앱(WorkoutLiveModule)과 위젯(WorkoutLiveWidget)이 같이 쓰는 내용. 위젯 쪽에는 plugins/withWorkoutLive.js 가 이 파일을 베껴 넣는다.
/// 칸의 뜻은 src/utils/stopwatchState.ts 의 StopwatchState 와 같다(안드로이드와 한 벌).
@available(iOS 16.2, *)
struct WorkoutAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    /// rest 쉬는 중 · turn 세트 차례 · doing 세트 하는 중 · idle 시간 없음
    var mode: String
    /// epoch ms
    var endsAt: Double
    var from: Double
    var since: Double
    /// 상태마다의 작은 글씨
    var rest: String
    var turn: String
    var doing: String
    var idle: String
    /// 다음에 할 것
    var name: String
    var detail: String
  }
}
