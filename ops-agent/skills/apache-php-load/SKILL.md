---
name: apache-php-load
description: Нагрузка Apache с mod_php на BitrixVM. Когда кончились воркеры, сайт долго открывается, 503/504, рост памяти httpd.
---

# apache-php-load

## Цель и когда применять

Понять, упирается ли сайт в Apache: закончились воркеры (`MaxRequestWorkers`), растёт память дочерних процессов, PHP-запросы выполняются долго.

## Пороги (TODO(user): подтвердить)

- Занято воркеров **> 80%** от `MaxRequestWorkers`.
- `load average (1 мин)` **> числа ядер**.
- Время ответа по `%D`: **p95 > 2 с**.
- RSS одного `httpd`: **> 200 МБ**.

## Входные параметры

- Сервер из `servers/inventory.yaml`, окно `--minutes` (по умолчанию 60).
- Пути access/error Apache и наличие `%D` — из реестра.
- `MaxRequestWorkers` — `TODO(user)` в реестре, если не заполнен.

PHP — модуль Apache, не FPM. Признаков FPM не искать.

## Шаги

1. `scripts/system/sys-snapshot.sh --top 15`
2. `scripts/logs/access-summary.sh --kind apache --log <access> --minutes 60`
3. Если есть `%D`: `scripts/logs/slow-requests.sh --kind apache --log <access> --minutes 60 --slow-ms 2000`
4. `scripts/logs/error-summary.sh --log <apache error> --minutes 60`
5. Точечно: `ps -eo comm | grep -c httpd`, `ss -tan | grep -c ':80 '`
6. Если медленные запросы идут в БД — скиллы `mysql-health` и `mysql-slow-queries`.

## Что считать аномалией

- Число `httpd` близко к `MaxRequestWorkers` плюс 503/504.
- Рост RSS со временем.
- `load average` выше числа ядер при невысоком CPU пользователя.
- `zombie`/`defunct`, OOM в ядре.
- Много `PHP Fatal error: Allowed memory size ... exhausted`.

## Интерпретация и гипотезы

- Воркеры закончились, память высокая → утечка или большой объём данных на запрос.
- Воркеры заняты долго, CPU низкий → ждут БД: `mysql-health`, `processlist.sql`.
- OOM в ядре → процессы убиваются, отсюда 500/502; только запись ядра.
- Рост по одному URL → компонент Bitrix, не «весь сервер».

## Формат отчёта

`reports/YYYY-MM-DD_<server>_apache-php-load.md`. В ограничениях указать, что PHP под Apache, метрик FPM нет.

## Запреты и ограничения

- Не перезапускать Apache, не менять `MaxRequestWorkers`, `memory_limit`, `php.ini`.
- Не выполнять `kill` процессов `httpd`.
- Не запускать PHP-код и не создавать файлы на сервере.
