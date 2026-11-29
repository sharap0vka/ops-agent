-- processlist.sql — активные запросы и распределение по состояниям/пользователям.
-- Запуск: ./run-sql.sh processlist.sql
-- Порог «долгого» запроса (TIME >= N) меняйте осознанно: по умолчанию 2 секунды.

SELECT ID, USER, HOST, DB, COMMAND, TIME, STATE, LEFT(INFO, 120) AS INFO
FROM information_schema.PROCESSLIST
WHERE COMMAND <> 'Sleep' AND TIME >= 2
ORDER BY TIME DESC
LIMIT 30;

SELECT STATE, COUNT(*) AS connections
FROM information_schema.PROCESSLIST
GROUP BY STATE
ORDER BY connections DESC
LIMIT 20;

SELECT USER, HOST, COUNT(*) AS connections
FROM information_schema.PROCESSLIST
GROUP BY USER, HOST
ORDER BY connections DESC
LIMIT 20;
