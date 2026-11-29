-- slow-digest.sql — тяжёлые запросы по сводке performance_schema.
-- Запуск: ./run-sql.sh slow-digest.sql
-- Требует performance_schema = ON и включённых consumers statements_digest.
-- Если PS выключена (SHOW VARIABLES LIKE 'performance_schema' = OFF), используйте
-- запасной путь из плейбука: mysqldumpslow или pt-query-digest по slow-логу.

SELECT
  SCHEMA_NAME,
  LEFT(DIGEST_TEXT, 100) AS query_digest,
  COUNT_STAR AS calls,
  ROUND(SUM_TIMER_WAIT / 1000000000000, 3) AS total_sec,
  ROUND(AVG_TIMER_WAIT / 1000000000, 3) AS avg_ms,
  ROUND(SUM_ROWS_EXAMINED / IFNULL(NULLIF(SUM_ROWS_SENT, 0), 1), 1) AS examined_per_sent,
  SUM_NO_INDEX_USED AS no_index
FROM performance_schema.events_statements_summary_by_digest
WHERE DIGEST_TEXT IS NOT NULL
ORDER BY SUM_TIMER_WAIT DESC
LIMIT 20;

-- По среднему времени: кандидаты на разбор через EXPLAIN.
SELECT
  SCHEMA_NAME,
  LEFT(DIGEST_TEXT, 100) AS query_digest,
  COUNT_STAR AS calls,
  ROUND(AVG_TIMER_WAIT / 1000000000, 3) AS avg_ms,
  SUM_NO_INDEX_USED AS no_index
FROM performance_schema.events_statements_summary_by_digest
WHERE DIGEST_TEXT IS NOT NULL
ORDER BY AVG_TIMER_WAIT DESC
LIMIT 20;

-- По отношению examined/sent: кандидаты на индексы.
SELECT
  SCHEMA_NAME,
  LEFT(DIGEST_TEXT, 100) AS query_digest,
  COUNT_STAR AS calls,
  SUM_ROWS_EXAMINED AS rows_examined,
  SUM_ROWS_SENT AS rows_sent,
  ROUND(SUM_ROWS_EXAMINED / IFNULL(NULLIF(SUM_ROWS_SENT, 0), 1), 1) AS examined_per_sent
FROM performance_schema.events_statements_summary_by_digest
WHERE SUM_ROWS_SENT > 0 AND SUM_ROWS_EXAMINED > 1000
ORDER BY examined_per_sent DESC
LIMIT 20;
