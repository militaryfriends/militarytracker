#!/bin/bash
# 켠 폰에 앱을 깔고 Maestro 흐름을 차례로 돌린다. 하나가 실패해도 다음을 돈다.
NAME=$1; SIZE=$2; DENS=$3; FONT=$4; EMAIL=$5
export PATH=$PATH:$HOME/.maestro/bin MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=180000
O=$PWD/out; P=com.militaryfriends.militarytracker
adb shell wm size $SIZE; adb shell wm density $DENS; adb shell settings put system font_scale $FONT
adb shell settings put global hide_error_dialogs 1
adb logcat -G 16M; adb logcat -c
adb install -r apk/app.apk
node devicecheck/ai.cjs > $O/ai.log 2>&1 &
node devicecheck/help.cjs > $O/help.log 2>&1 &
sleep 3
for f in $(ls devicecheck/flows/[0-9]*.yaml); do
  b=$(basename $f .yaml)
  echo "== $b"; mkdir -p $O/$b
  (cd $O/$b && timeout 1200 maestro test --env DEV=$NAME --env EMAIL=$EMAIL --debug-output $O/$b/debug --flatten-debug-output $OLDPWD/$f > maestro.txt 2>&1); echo "$b $?" | tee -a $O/result.txt
  adb exec-out screencap -p > $O/$b/zz-end.png
  adb shell uiautomator dump /sdcard/u.xml > /dev/null 2>&1 && adb pull /sdcard/u.xml $O/$b/zz-end.xml > /dev/null 2>&1
done
false && mkdir -p $O/09-widget; false && timeout 600 python3 devicecheck/widget.py $O/09-widget $SIZE > $O/09-widget/log.txt 2>&1; echo "09-widget $?" | tee -a $O/result.txt
find $O -path '*takeScreenshot*' -name '*.png' | while read f; do d=$(echo $f | sed 's#/debug/.*##'); mv "$f" $d/; done
adb logcat -d -b crash > $O/crash.txt
adb logcat -d | grep -E "ReactNativeJS|AndroidRuntime|FATAL|ANR in|am_anr|$P" | tail -4000 > $O/log.txt
adb shell dumpsys meminfo $P > $O/mem.txt
pkill -f devicecheck/ || true
exit 0
