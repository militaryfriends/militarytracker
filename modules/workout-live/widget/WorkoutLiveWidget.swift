import ActivityKit
import SwiftUI
import WidgetKit

@main
struct WorkoutLiveBundle: WidgetBundle {
  var body: some Widget {
    TodayWidget()
    WorkoutLiveWidget()
  }
}

private let red = Color(red: 0xD1 / 255, green: 0x38 / 255, blue: 0x48 / 255)
private let black = Color(red: 0x09 / 255, green: 0x09 / 255, blue: 0x0A / 255)
private let dim = Color.white.opacity(0.62)

/// 지금 그릴 것. 휴식이 끝난 뒤에는 앱이 멈춰 있어도 '세트 차례'로 바꿔 읽는다
private struct Shown {
  let label: String
  let name: String
  let detail: String
  /// 숫자가 세는 구간. 없으면 숫자가 없다
  let span: ClosedRange<Date>?
  let down: Bool
  let hot: Bool
  /// 다시 그리지 않아도 끝까지 네 글자(9:59)로 남는가
  var short: Bool { down && (span?.upperBound.timeIntervalSinceNow ?? 0) < 600 }

  init(_ s: WorkoutAttributes.ContentState, stale: Bool) {
    name = s.name
    detail = s.detail
    func at(_ ms: Double) -> Date { Date(timeIntervalSince1970: ms / 1000) }
    let over = s.mode == "rest" && (stale || at(s.endsAt) <= Date())
    if s.mode == "rest" && !over {
      label = s.rest; down = true; hot = false
      span = at(min(s.from, s.endsAt - 1000))...at(s.endsAt)
    } else if (over && s.turn.isEmpty) || s.mode == "idle" || s.since + s.endsAt <= 0 || (stale && !over) {
      label = s.idle; down = false; hot = false; span = nil
    } else {
      let from = over ? s.endsAt : s.since
      let doing = !over && s.mode == "doing"
      label = doing ? s.doing : s.turn; down = false; hot = !doing
      span = at(from)...at(from + 3_600_000)
    }
  }
}

/// 주인공인 숫자. 자릿수가 바뀌어도 흔들리지 않게 폭이 같은 숫자로
private struct Digits: View {
  let s: Shown
  let size: CGFloat
  var align: TextAlignment = .leading

  var body: some View {
    if let span = s.span {
      Text(timerInterval: span, countsDown: s.down)
        .font(.system(size: size, weight: .semibold))
        .monospacedDigit()
        .multilineTextAlignment(align)
        .lineLimit(1)
        .foregroundStyle(s.hot ? red : .white)
    }
  }
}

/// 숫자 아래: 줄어드는 선, 종목과 무게 · 횟수
private struct Foot: View {
  let s: Shown

  var body: some View {
    VStack(alignment: .leading, spacing: 9) {
      if s.down, let span = s.span {
        ProgressView(timerInterval: span, countsDown: true, label: { EmptyView() }, currentValueLabel: { EmptyView() })
          .progressViewStyle(.linear)
          .tint(red)
      }
      HStack(alignment: .firstTextBaseline, spacing: 12) {
        // 이름이 길면 이름만 줄인다. 무게 · 횟수는 늘 다 보인다
        Text(s.name).lineLimit(1).truncationMode(.tail)
        Spacer(minLength: 0)
        Text(s.detail).lineLimit(1).monospacedDigit().layoutPriority(1)
      }
      .font(.system(size: 16, weight: .semibold))
      .foregroundStyle(.white)
    }
  }
}

private struct Logo: View {
  let size: CGFloat
  var body: some View { Image("mt_logo").resizable().scaledToFit().frame(width: size, height: size) }
}

private struct LockCard: View {
  let s: Shown

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack {
        Text(s.label).font(.system(size: 15, weight: .medium)).foregroundStyle(dim).lineLimit(1)
        Spacer(minLength: 8)
        Logo(size: 20)
      }
      Digits(s: s, size: 60)
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, s.down ? -3 : 0)
      Foot(s: s).padding(.top, s.span == nil ? 12 : 2)
    }
    .padding(.horizontal, 18)
    .padding(.vertical, 14)
    .dynamicTypeSize(...DynamicTypeSize.xLarge)
  }
}

struct WorkoutLiveWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: WorkoutAttributes.self) { context in
      LockCard(s: Shown(context.state, stale: context.isStale))
        .activityBackgroundTint(black)
        .activitySystemActionForegroundColor(.white)
    } dynamicIsland: { context in
      let s = Shown(context.state, stale: context.isStale)
      return DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          // 카메라 옆이라 좁다. 긴 말(영어)은 줄임표 대신 글자를 조금 줄인다
          Text(s.label).font(.system(size: 15, weight: .medium)).foregroundStyle(dim).lineLimit(1).minimumScaleFactor(0.7).padding(.leading, 6)
        }
        DynamicIslandExpandedRegion(.trailing) { Logo(size: 20).padding(.trailing, 6) }
        DynamicIslandExpandedRegion(.bottom) {
          VStack(alignment: .leading, spacing: 0) {
            // 펼친 아일랜드는 높이가 정해져 있어 넘치면 아랫줄이 잘린다
            Digits(s: s, size: 46).frame(maxWidth: .infinity, alignment: .leading).padding(.top, -8).padding(.bottom, -3)
            Foot(s: s)
          }
          .padding(.horizontal, 6)
        }
      } compactLeading: {
        Logo(size: 18)
      } compactTrailing: {
        // 시간 글자는 줄 수 있는 폭을 다 가져간다. 폭을 정해 주지 않으면 아일랜드가 길게 벌어진다
        Digits(s: s, size: 15, align: .trailing).frame(width: s.span == nil ? 0 : s.short ? 40 : 50, alignment: .trailing)
      } minimal: {
        if s.span == nil { Logo(size: 18) } else { Digits(s: s, size: 11, align: .center) }
      }
      .keylineTint(red)
    }
  }
}
