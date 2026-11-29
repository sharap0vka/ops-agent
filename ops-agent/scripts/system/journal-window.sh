#!/usr/bin/env bash
#
# journal-window.sh — события journalctl за окно, сгруппированные по юнитам.
#
# Назначение: показать, какие юниты писали предупреждения и ошибки за период,
# с количеством и временным диапазоном по каждому.
#
# Параметры:
#   --minutes N     окно в минутах (по умолчанию 60)
#   --priority L    минимальный приоритет journalctl (по умолчанию warning)
#   --top N         число юнитов в выводе (по умолчанию 20)
#   --limit N       общий лимит строк вывода (по умолчанию 200)
#   --unit NAME     ограничить одним юнитом (необязательно)
#
# Пример:
#   ./journal-window.sh --minutes 30 --priority err
#
# Допущения: systemd-journald; формат short-iso, где третье поле — юнит.
# Утилиты: journalctl, awk, sort, mktemp.
#
set -u -o pipefail

MINUTES=60
PRIORITY=warning
TOP=20
LIMIT=200
UNIT=""

usage() { sed -n '2,17p' "$0" | sed 's/^# \{0,1\}//'; }

while [ $# -gt 0 ]; do
    case "$1" in
        --minutes)  MINUTES="${2:-60}"; shift 2 ;;
        --priority) PRIORITY="${2:-warning}"; shift 2 ;;
        --top)      TOP="${2:-20}"; shift 2 ;;
        --limit)    LIMIT="${2:-200}"; shift 2 ;;
        --unit)     UNIT="${2:-}"; shift 2 ;;
        -h|--help)  usage; exit 0 ;;
        *) echo "неизвестный параметр: $1" >&2; usage >&2; exit 1 ;;
    esac
done

command -v journalctl >/dev/null 2>&1 || { echo "journalctl недоступен" >&2; exit 2; }

tmpdir=$(mktemp -d /dev/shm/journal-win.XXXXXX 2>/dev/null || mktemp -d)
trap 'rm -rf "$tmpdir"' EXIT

journalctl --since "-${MINUTES} min" -p "$PRIORITY" --no-pager -o short-iso ${UNIT:+-u "$UNIT"} \
    > "$tmpdir/in.txt" 2>/dev/null || true

if [ ! -s "$tmpdir/in.txt" ]; then
    echo "за период ${MINUTES} мин записей с приоритетом ${PRIORITY} и выше нет"
    exit 0
fi

awk -v out="$tmpdir" '
{
    ts = $1
    unit = $3
    if (unit == "") unit = "(без юнита)"
    cnt[unit]++
    if (!(unit in first)) { first[unit] = ts; order[++n] = unit }
    last[unit] = ts
    total++
}
END {
    printf "записей: %d, юнитов: %d\n", total, n > (out "/meta.txt")
    for (i = 1; i <= n; i++) {
        u = order[i]
        printf "%d\t%s\t%s\t%s\n", cnt[u], first[u], last[u], u > (out "/units.txt")
    }
}' "$tmpdir/in.txt"

head -n 2 "$tmpdir/meta.txt"
echo ""
echo "== Юниты по количеству записей: количество, первое, последнее =="
sort -k1,1nr "$tmpdir/units.txt" | head -n "$TOP"

echo ""
echo "== Сокращённые примеры записей =="
head -n "$TOP" "$tmpdir/in.txt" | cut -c1-200

exit 0
