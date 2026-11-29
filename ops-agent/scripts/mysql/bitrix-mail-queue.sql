-- bitrix-mail-queue.sql — очередь почтовых событий Bitrix.
-- Запуск: ./run-sql.sh bitrix-mail-queue.sql
-- ВАЖНО: префикс таблиц по умолчанию b_ (TODO(user): подтвердить префикс).

-- Сколько событий не отправлено.
SELECT COUNT(*) AS unsent_events
FROM b_event
WHERE SUCCESS_EXEC = 'N';

-- Самое старое неотправленное событие: его возраст и есть «застрявшая» почта.
SELECT ID, EVENT_NAME, DATE_INSERT, TIMESTAMP_X
FROM b_event
WHERE SUCCESS_EXEC = 'N'
ORDER BY ID ASC
LIMIT 20;

-- Распределение по типам событий, чтобы понять, что именно копится.
SELECT EVENT_NAME, COUNT(*) AS cnt
FROM b_event
WHERE SUCCESS_EXEC = 'N'
GROUP BY EVENT_NAME
ORDER BY cnt DESC
LIMIT 20;
