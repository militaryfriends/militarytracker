# 위젯 파일을 그대로 가져오되, 크기(widgetFamily)만 밖에서 정할 수 있게 바꾼다 (시뮬레이터에서 그림으로 찍으려고)
s = open('../../modules/workout-live/widget/HomeWidget.swift', encoding='utf8').read()
a = "struct TodayView: View {\n  @Environment(\\.widgetFamily) private var family\n"
assert s.count(a) == 1
open('App/HomeWidget.swift', 'w', encoding='utf8').write(s.replace(a, "struct TodayView: View {\n  var family: WidgetFamily = .systemSmall\n"))
