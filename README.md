# Метео Серёдка ULOR

Погода для полётов с аэродрома Серёдка (ULOR), Псковская область: https://9901503-wq.github.io/seredka-meteo/

Статическое приложение без сборки: `index.html`, `style.css`, `app.js` (экраны), `core.js` (расчёты), `map.js` (карта), `sw.js` (работа без связи). `scripts/fetch-data.mjs` запускается в GitHub Actions и складывает запасные данные в `data/aviation.json`.

Проверка расчётов: `node --test "tests/*.test.mjs"`.

При изменении файлов поднять номер `CACHE` в `sw.js`, иначе телефоны останутся на старой версии.

## Приложение для Android

Папка `android`: приложение «Метео ULOR» (`aero.seredka.meteo`), которое открывает сайт во весь экран. Экраны и данные берутся с сайта, поэтому после обновления сайта APK пересобирать не нужно.

Пересборка нужна, только если меняются значок, название или адрес:

1. Поднять `versionCode` и `versionName` в `android/app/build.gradle`, отправить в main.
2. `gh workflow run android.yml -f mode=build`, затем скачать артефакт `apk`: неподписанный APK и `apksigner.jar`.
3. Подписать тем же ключом (он хранится у владельца, в репозитории его нет):
   `java -jar apksigner.jar sign --ks seredka-meteo.p12 --ks-type PKCS12 --ks-key-alias seredka --ks-pass file:password.txt --out Meteo-ULOR.apk unsigned.apk`

С другим ключом телефон не примет обновление поверх установленного приложения. Отпечаток ключа записан в репозитории `9901503-wq.github.io`, файл `.well-known/assetlinks.json`: без него в приложении видна адресная строка.

## Источники

- Прогноз: Open-Meteo (CC BY 4.0). METAR и TAF: VATSIM, NOAA.
- Снимок карты: Sentinel-2 cloudless 2020, https://s2maps.eu, EOX IT Services GmbH (содержит изменённые данные Copernicus Sentinel 2020). Контур озера и названия: © участники OpenStreetMap, ODbL.
- Шрифты Golos Text и Sofia Sans Extra Condensed: SIL OFL 1.1. Иконки Phosphor: MIT.
