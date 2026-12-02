-- table-sizes.sql — крупнейшие таблицы по данным и индексам.
-- Запуск: ./run-sql.sh table-sizes.sql
-- DATA_FREE показывает фрагментацию (полезно для решения об OPTIMIZE — делает человек).

SELECT
  TABLE_SCHEMA,
  TABLE_NAME,
  ENGINE,
  TABLE_ROWS,
  ROUND(DATA_LENGTH / 1048576, 1) AS data_mb,
  ROUND(INDEX_LENGTH / 1048576, 1) AS index_mb,
  ROUND(DATA_FREE / 1048576, 1) AS free_mb
FROM information_schema.TABLES
WHERE TABLE_SCHEMA NOT IN ('information_schema', 'performance_schema', 'mysql', 'sys')
ORDER BY (DATA_LENGTH + INDEX_LENGTH) DESC
LIMIT 30;
