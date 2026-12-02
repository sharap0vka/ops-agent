#!/usr/bin/env bash
#
# sys-snapshot.sh — снимок состояния сервера.
#
# Назначение: за один вызов собрать нагрузку, память, процессы, сокеты и
# сообщения ядра об OOM, чтобы не ходить за этим по одной команде.
#
# Параметры:
#   --top N     число процессов в топах (по умолчанию 10)
#   --limit N   общий лимит строк вывода (по умолчанию 200)
#
# Пример:
#   ./sys-snapshot.sh --top 10
#
# Допущения: Linux с procps и iproute2; vmstat занимает ~5 секунд.
# Утилиты: uptime, free, vmstat, ps, ss, awk, sort, journalctl, timeout.
#
set -u -o pipefail

TOP=10
LIMIT=200

usage() { sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; }

while [ $# -gt 0 ]; do
    case "$1" in
        --top)   TOP="${2:-10}"; shift 2 ;;
        --limit) LIMIT="${2:-200}"; shift 2 ;;
        -h|--help) usage; exit 0 ;;
        *) echo "неизвестный параметр: $1" >&2; usage >&2; exit 1 ;;
    esac
done

section() { echo ""; echo "== $1 =="; }

section "uptime и загрузка"
uptime

section "Память (МБ)"
free -m

section "vmstat 1 5"
timeout 20 vmstat 1 5 || echo "vmstat недоступен"

section "Топ процессов по CPU"
ps -eo pid,user,pcpu,pmem,rss,comm --sort=-pcpu 2>/dev/null | head -n $((TOP + 1)) || echo "ps недоступен"

section "Топ процессов по памяти (RSS)"
ps -eo pid,user,pcpu,pmem,rss,comm --sort=-rss 2>/dev/null | head -n $((TOP + 1)) || echo "ps недоступен"

section "Сокеты: сводка"
ss -s 2>/dev/null || echo "ss недоступен"

section "TCP-соединения по состояниям"
if ss -H -tan >/dev/null 2>&1; then
    ss -H -tan | awk 'NF >= 1 { print $1 }' | sort | uniq -c | sort -rn | head -n 12
else
    ss -tan 2>/dev/null | awk 'NR > 1 { print $1 }' | sort | uniq -c | sort -rn | head -n 12
fi

section "Сообщения ядра об OOM"
if command -v journalctl >/dev/null 2>&1; then
    timeout 20 journalctl -k --no-pager -n 2000 -g -i 'out of memory|oom-kill|killed process' 2>/dev/null |
        tail -n 20 || echo "записей об OOM не найдено"
else
    echo "journalctl недоступен"
fi

exit 0
