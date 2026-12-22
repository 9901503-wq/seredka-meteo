# Метео Серёдка ULOR

Погода для полётов с аэродрома Серёдка (ULOR), Псковская область: https://9901503-wq.github.io/seredka-meteo/

Статическое приложение без сборки: `index.html`, `style.css`, `app.js` (экраны), `core.js` (расчёты), `map.js` (карта), `sw.js` (работа без связи). `scripts/fetch-data.mjs` запускается в GitHub Actions и складывает запасные данные в `data/aviation.json`.

Проверка расчётов: `node --test "tests/*.test.mjs"`.

При изменении файлов поднять номер `CACHE` в `sw.js`, иначе телефоны останутся на старой версии.

## Приложение для Android

Сайт готов к упаковке: есть манифест, иконки (в том числе maskable), снимки экрана и работа без связи.

1. Открыть https://www.pwabuilder.com, вставить адрес сайта, выбрать Android и скачать пакет.
2. В пакете будут APK, ключ подписи и файл `assetlinks.json`. Ключ сохранить: без него нельзя выпустить обновление.
3. `assetlinks.json` должен открываться по адресу `https://9901503-wq.github.io/.well-known/assetlinks.json`. Для этого нужен отдельный репозиторий `9901503-wq.github.io`. Без этого файла приложение работает, но сверху видна адресная строка.
4. Установить APK на телефон или загрузить в RuStore.

Данные и экраны приложение берёт с сайта, поэтому после обновления сайта APK пересобирать не нужно.

## Источники

- Прогноз: Open-Meteo (CC BY 4.0). METAR и TAF: VATSIM, NOAA.
- Снимок карты: Sentinel-2 cloudless 2020, https://s2maps.eu, EOX IT Services GmbH (содержит изменённые данные Copernicus Sentinel 2020). Контур озера и названия: © участники OpenStreetMap, ODbL.
- Шрифты Golos Text и Sofia Sans Extra Condensed: SIL OFL 1.1. Иконки Phosphor: MIT.
