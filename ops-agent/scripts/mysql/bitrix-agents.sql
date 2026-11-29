-- bitrix-agents.sql — состояние агентов Bitrix.
-- Запуск: ./run-sql.sh bitrix-agents.sql
-- ВАЖНО: префикс таблиц по умолчанию b_. Если проект использует другой префикс,
-- замените b_agent и b_option на свои (TODO(user): подтвердить префикс).

-- Сколько агентов просрочено (должны были выполниться и не выполняются).
SELECT COUNT(*) AS overdue_agents
FROM b_agent
WHERE ACTIVE = 'Y'
  AND RUNNING = 'N'
  AND NEXT_EXEC < NOW() - INTERVAL 10 MINUTE;

-- Самые просроченные агенты.
SELECT ID, NAME, MODULE_ID, AGENT_INTERVAL, DATE_EXEC, NEXT_EXEC, RUNNING
FROM b_agent
WHERE ACTIVE = 'Y'
  AND NEXT_EXEC < NOW() - INTERVAL 10 MINUTE
ORDER BY NEXT_EXEC ASC
LIMIT 20;

-- Агенты, которые ещё ни разу не выполнялись.
SELECT COUNT(*) AS never_run_agents
FROM b_agent
WHERE ACTIVE = 'Y' AND DATE_EXEC IS NULL;

-- Управление агентами: cron или хиты.
SELECT NAME, VALUE
FROM b_option
WHERE NAME IN ('agents_use_crontab', 'check_agents_interval')
LIMIT 10;
