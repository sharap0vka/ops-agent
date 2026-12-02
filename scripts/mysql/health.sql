-- health.sql — ключевые показатели MySQL/Percona. Только чтение.
-- Запуск: ./run-sql.sh health.sql
-- MAX_EXECUTION_TIME действует только на SELECT, это SHOW — он и так безопасен.

SHOW GLOBAL STATUS WHERE Variable_name IN (
  'Uptime','Questions','Connections','Threads_connected','Threads_running',
  'Max_used_connections','Aborted_connects','Aborted_clients','Slow_queries',
  'Innodb_buffer_pool_read_requests','Innodb_buffer_pool_reads',
  'Innodb_buffer_pool_pages_free','Innodb_buffer_pool_pages_total',
  'Innodb_row_lock_waits','Innodb_row_lock_time_avg',
  'Created_tmp_disk_tables','Created_tmp_tables','Open_tables','Opened_tables'
);

SHOW GLOBAL VARIABLES WHERE Variable_name IN (
  'version','version_comment','max_connections','wait_timeout','interactive_timeout',
  'slow_query_log','long_query_time','slow_query_log_file','performance_schema',
  'innodb_buffer_pool_size','innodb_buffer_pool_instances','tmp_table_size',
  'max_heap_table_size','table_open_cache','table_definition_cache'
);
