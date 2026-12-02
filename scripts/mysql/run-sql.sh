#!/usr/bin/env bash
#
# run-sql.sh — read-only запуск SQL-файла под отдельным пользователем MySQL.
#
# Назначение: выполнить подготовленный .sql из scripts/mysql на сервере, не
# создавая там временных файлов и не давая запросу выполняться бесконечно.
#
# Параметры:
#   $1              путь к SQL-файлу (обязателен)
#   --file PATH     то же самое в форме ключа
#
# Пример:
#   ./run-sql.sh health.sql
#   ./run-sql.sh --file bitrix-agents.sql
#
# Допущения:
#   - параметры подключения лежат в $HOME/.ops-agent.my.cnf (права 600);
#   - пользователь MySQL имеет права только на чтение;
#   - MAX_EXECUTION_TIME действует только на SELECT, поэтому все SQL-файлы
#     пишутся с LIMIT.
# Утилиты: mysql.
#
set -u -o pipefail

SQL_FILE=""

while [ $# -gt 0 ]; do
    case "$1" in
        --file) SQL_FILE="${2:-}"; shift 2 ;;
        -h|--help) sed -n '2,24p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
        *) SQL_FILE="$1"; shift ;;
    esac
done

[ -n "$SQL_FILE" ] || { echo "не задан SQL-файл" >&2; exit 1; }

script_dir=$(cd -- "$(dirname -- "$0")" && pwd)
case "$SQL_FILE" in
    /*) sql_path="$SQL_FILE" ;;
    *)  sql_path="$script_dir/$SQL_FILE" ;;
esac

[ -r "$sql_path" ] || { echo "SQL-файл не читается: $sql_path" >&2; exit 1; }

command -v mysql >/dev/null 2>&1 || { echo "клиент mysql не найден" >&2; exit 2; }

cnf="$HOME/.ops-agent.my.cnf"
[ -r "$cnf" ] || {
    echo "нет файла опций: $cnf" >&2
    echo "создайте его на сервере с правами 600 и секцией [client]" >&2
    exit 3
}

exec mysql --defaults-extra-file="$cnf" \
    --init-command="SET SESSION TRANSACTION READ ONLY; SET SESSION MAX_EXECUTION_TIME=30000" \
    -t < "$sql_path"
