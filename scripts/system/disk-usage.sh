#!/usr/bin/env bash
#
# disk-usage.sh — аудит дискового пространства.
#
# Назначение: показать заполнение и иноды, крупнейшие каталоги, крупные файлы,
# удалённые но открытые файлы и размеры каталогов логов.
#
# Параметры:
#   --path DIR      где искать крупные каталоги (по умолчанию /)
#   --log-dir DIR   каталог логов для подсчёта размера; параметр можно повторять
#   --min-size M    порог крупного файла (по умолчанию +500M)
#   --top N         число строк в топах (по умолчанию 20)
#   --limit N       общий лимит строк вывода (по умолчанию 200)
#
# Пример:
#   ./disk-usage.sh --path /home/bitrix --min-size +1G --log-dir /var/log
#
# Допущения: GNU find и du (CentOS 9); lsof ищется через command -v.
# Утилиты: df, du, find, sort, head, awk, lsof (опционально), timeout.
#
set -u -o pipefail

SEARCH_PATH="/"
LOG_DIRS=()
MIN_SIZE="+500M"
TOP=20
LIMIT=200

usage() { sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'; }

while [ $# -gt 0 ]; do
    case "$1" in
        --path)     SEARCH_PATH="${2:-/}"; shift 2 ;;
        --log-dir)  LOG_DIRS+=("${2:-}"); shift 2 ;;
        --min-size) MIN_SIZE="${2:-+500M}"; shift 2 ;;
        --top)      TOP="${2:-20}"; shift 2 ;;
        --limit)    LIMIT="${2:-200}"; shift 2 ;;
        -h|--help)  usage; exit 0 ;;
        *) echo "неизвестный параметр: $1" >&2; usage >&2; exit 1 ;;
    esac
done

[ -d "$SEARCH_PATH" ] || { echo "каталог не найден: $SEARCH_PATH" >&2; exit 1; }

section() { echo ""; echo "== $1 =="; }

section "Файловые системы (df -hT)"
df -hT 2>/dev/null | head -n $((TOP + 1))

section "Иноды (df -i)"
df -i 2>/dev/null | head -n $((TOP + 1))

section "Крупнейшие каталоги: $SEARCH_PATH (глубина 2)"
timeout 120 du -xh --max-depth=2 "$SEARCH_PATH" 2>/dev/null |
    sort -rn | head -n "$TOP" || echo "du не смог обойти каталог"

section "Крупные файлы ($MIN_SIZE) в $SEARCH_PATH"
timeout 120 find "$SEARCH_PATH" -xdev -type f -size "$MIN_SIZE" 2>/dev/null |
    head -n "$TOP" || echo "крупных файлов не найдено"

section "Удалённые, но открытые файлы"
if command -v lsof >/dev/null 2>&1; then
    timeout 60 lsof +L1 2>/dev/null | head -n "$TOP" || echo "lsof не дал результата"
else
    echo "lsof не установлен: проверка пропущена"
fi

section "Размеры каталогов логов"
if [ "${#LOG_DIRS[@]}" -gt 0 ]; then
    for d in "${LOG_DIRS[@]}"; do
        if [ -d "$d" ]; then
            timeout 60 du -sh "$d" 2>/dev/null
        else
            echo "нет каталога: $d"
        fi
    done
else
    echo "каталоги логов не заданы (--log-dir)"
fi

exit 0
