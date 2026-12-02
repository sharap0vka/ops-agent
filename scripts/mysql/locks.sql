-- locks.sql — ожидания блокировок InnoDB для MySQL/Percona 8.0.
-- Запуск: ./run-sql.sh locks.sql
-- Для 5.7 используйте locks-5.7.sql (information_schema.innodb_lock_waits).

SELECT
  r.trx_mysql_thread_id AS waiting_thread,
  r.trx_id AS waiting_trx,
  LEFT(r.trx_query, 100) AS waiting_query,
  TIMESTAMPDIFF(SECOND, r.trx_wait_started, NOW()) AS wait_sec,
  b.trx_mysql_thread_id AS blocking_thread,
  b.trx_id AS blocking_trx,
  LEFT(b.trx_query, 100) AS blocking_query
FROM performance_schema.data_lock_waits w
JOIN information_schema.INNODB_TRX r ON r.trx_id = w.REQUESTING_ENGINE_TRANSACTION_ID
JOIN information_schema.INNODB_TRX b ON b.trx_id = w.BLOCKING_ENGINE_TRANSACTION_ID
ORDER BY wait_sec DESC
LIMIT 20;

-- Активные транзакции: длинные и «спящие» держатели блокировок.
SELECT
  trx_id,
  trx_state,
  trx_started,
  TIMESTAMPDIFF(SECOND, trx_started, NOW()) AS age_sec,
  trx_mysql_thread_id AS thread_id,
  LEFT(trx_query, 100) AS query
FROM information_schema.INNODB_TRX
ORDER BY age_sec DESC
LIMIT 20;
