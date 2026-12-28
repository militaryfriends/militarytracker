import ActivityKit
import SwiftUI

@main struct LookApp: App {
  var body: some Scene { WindowGroup { Color.black.ignoresSafeArea().task { await go() } } }

  func go() async {
    for a in Activity<WorkoutAttributes>.activities { await a.end(nil, dismissalPolicy: .immediate) }
    let e = ProcessInfo.processInfo.environment
    let mode = e["mode"] ?? "rest", sec = Double(e["sec"] ?? "92")! * 1000, of = Double(e["of"] ?? "120")! * 1000
    let en = e["lang"] == "en", now = Date().timeIntervalSince1970 * 1000, rest = mode == "rest"
    let s = WorkoutAttributes.ContentState(
      mode: mode, endsAt: rest ? now + sec : 0, from: rest ? now + sec - of : 0, since: rest || mode == "idle" ? 0 : now - sec,
      rest: en ? "Rest · Set 3 next" : "휴식 · 다음 3세트", turn: en ? "Time for set 3" : "3세트 차례",
      doing: en ? "Set 3 in progress" : "3세트 하는 중", idle: "3세트 차례",
      name: en ? "Incline Dumbbell Bench Press With Pause" : "벤치프레스", detail: en ? "60kg × 10 reps" : "60kg × 10회")
    let stale: Date? = rest ? Date(timeIntervalSince1970: s.endsAt / 1000) : nil
    do { _ = try Activity.request(attributes: WorkoutAttributes(), content: .init(state: s, staleDate: stale), pushType: nil) } catch { print("LOOK", error) }
  }
}
