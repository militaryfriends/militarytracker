set -x
P=com.militaryfriends.look
adb install -r widgetlook/android/app/build/outputs/apk/debug/app-debug.apk
adb shell appwidget grantbind --package $P --user 0
adb logcat -c
adb shell am start -W -n $P/expo.modules.homewidget.LookActivity; sleep 4
adb exec-out screencap -p > out/a_hello.png
for n in ko_go ko_done ko_nofood ko_none ko_rest en_go en_done ja_go zh_nofood ko_long; do
  adb shell am start -W -n $P/expo.modules.homewidget.LookActivity --es name $n; sleep 2
  adb exec-out screencap -p > out/a_$n.png
done
adb logcat -d | grep -E "LOOK|AndroidRuntime|AppWidgetHostView|RemoteViews" | tail -60 > out/logcat.txt
adb shell dumpsys alarm | grep -A3 homewidget | head -20 > out/alarm.txt
true
