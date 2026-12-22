# Ставит APK на эмулятор, открывает его в Chrome и без Chrome, сохраняет снимки и журнал
set -x; mkdir -p shots; P=aero.seredka.meteo
adb install app.apk || exit 1
adb root; sleep 3; adb wait-for-device
# без сети проверка ничего не значит
# ping на серверах GitHub закрыт, поэтому подключаемся к самому сайту
for i in $(seq 1 24); do
  if adb shell "nc -w 4 9901503-wq.github.io 443 < /dev/null"; then NET=1; break; fi
  [ $((i % 8)) = 0 ] && adb shell "svc wifi disable; sleep 2; svc wifi enable"
  sleep 5
done
[ "$NET" = 1 ] || { echo "НА ЭМУЛЯТОРЕ НЕТ ИНТЕРНЕТА"; adb shell dumpsys connectivity | grep -E "NetworkAgentInfo|DnsAddresses" | head -5; exit 1; }
adb shell 'echo "chrome --disable-fre --no-default-browser-check --no-first-run" > /data/local/tmp/chrome-command-line'
adb shell am set-debug-app --persistent com.android.chrome
adb shell dumpsys package com.android.chrome | grep -m1 versionName
sleep 20; adb shell pm verify-app-links --re-verify $P; sleep 5; adb shell pm get-app-links $P | tee shots/links.txt
shot() { adb exec-out screencap -p > shots/$1.png; }
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1; sleep 3; shot splash; sleep 40; shot chrome
adb shell dumpsys activity activities | grep -m3 -i "ResumedActivity" | tee shots/activity.txt
adb shell am force-stop $P; adb shell pm disable-user --user 0 com.android.chrome
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1; sleep 30; shot webview
adb shell dumpsys activity activities | grep -m3 -i "ResumedActivity" | tee -a shots/activity.txt
adb logcat -d | grep -iE "FATAL|AndroidRuntime|OriginVerifier|digital_asset|$P" | tail -80 > shots/log.txt
adb logcat -d | grep -A25 "FATAL EXCEPTION" > shots/crash.txt
if grep -q "Process: $P" shots/crash.txt; then echo "ПРИЛОЖЕНИЕ УПАЛО"; exit 1; fi
if [ "$(grep -c "topResumedActivity.*\(chrome\|$P\)" shots/activity.txt)" -lt 2 ]; then echo "ЭКРАН НЕ ОТКРЫЛСЯ"; exit 1; fi
