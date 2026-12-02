---
name: bitrix-agents-cron
description: Агенты Bitrix, cron и очередь почты. Когда не приходят письма, не обновляются цены, задачи по расписанию не идут.
---

# bitrix-agents-cron

## Цель и когда применять

Понять, выполняются ли агенты и cron, не копятся ли просроченные агенты и очередь писем.

## Пороги (TODO(user): подтвердить)

- Просроченных агентов **> 0**; **> 10%** активных — критично.
- Просрочка самого старого **> 1 час**.
- Неотправленных в `b_event` **> 100** или старше **1 часа**.
- `agents_use_crontab` = `Y`, но cron-задач Bitrix не видно — противоречие.

## Входные параметры

- Сервер из `servers/inventory.yaml`.
- Префикс таблиц (по умолчанию `b_`) — `TODO(user)` в реестре.
- Источник cron — из реестра.
- Окно журнала по умолчанию 180 минут.

## Шаги

1. `scripts/bitrix/cron-review.sh --grep bitrix`
2. `scripts/mysql/run-sql.sh bitrix-agents.sql`
3. `scripts/mysql/run-sql.sh bitrix-mail-queue.sql`
4. `scripts/system/journal-window.sh --minutes 180`
5. `scripts/system/sys-snapshot.sh --top 10`
6. Если агенты просрочены и cron пуст — зафиксировать `agents_use_crontab` как факт, без исправлений.

## Что считать аномалией

- `overdue_agents > 0` при crontab и наличии задач.
- `never_run_agents > 0`.
- Очередь `b_event` растёт.
- Ошибки cron в журнале.
- `RUNNING = 'Y'` слишком долго.

## Интерпретация и гипотезы

- `agents_use_crontab = N` и нет трафика → просрочка ожидаема.
- Cron есть, задачи не запускаются → права, окружение, пути.
- Почта копится, агенты в порядке → почтовый сервер, не Bitrix.

## Формат отчёта

`reports/YYYY-MM-DD_<server>_bitrix-agents-cron.md`. E-mail и имена пользователей маскировать.

## Запреты и ограничения

- Не запускать агентов и `bitrix cron` вручную.
- Не менять `b_agent`, `b_option`, не чистить `b_event`.
- Не править cron и не `systemctl start/restart`.
