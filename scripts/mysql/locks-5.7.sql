-- locks-5.7.sql — ожидания блокировок InnoDB для MySQL/Percona 5.7.
-- Запуск: ./run-sql.sh locks-5.7.sql

SELECT
  r.trx_mysql_thread_id AS waiting_thread,
  r.trx_id AS waiting_trx,
  LEFT(r.trx_query, 100) AS waiting_query,
  TIMESTAMPDIFF(SECOND, r.trx_wait_started, NOW()) AS wait_sec,
  b.trx_mysql_thread_id AS blocking_thread,
  b.trx_id AS blocking_trx,
  LEFT(b.trx_query, 100) AS blocking_query
FROM information_schema.innodb_lock_waits w
JOIN information_schema.innodb_trx r ON r.trx_id = w.requesting_trx_id
JOIN information_schema.innodb_trx b ON b.trx_id = w.blocking_trx_id
ORDER BY wait_sec DESC
LIMIT 20;

SELECT
  trx_id,
  trx_state,
  trx_started,
  TIMESTAMPDIFF(SECOND, trx_started, NOW()) AS age_sec,
  trx_mysql_thread_id AS thread_id,
  LEFT(trx_query, 100) AS query
FROM information_schema.innodb_trx
ORDER BY age_sec DESC
LIMIT 20;
