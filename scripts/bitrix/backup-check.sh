#!/usr/bin/env bash
#
# backup-check.sh — свежесть и размеры резервных копий.
#
# Назначение: показать, когда сделана последняя копия, сколько их и сколько
# места они занимают; отметить устаревание по порогу.
#
# Параметры:
#   --dir DIR            каталог с копиями (обязателен)
#   --max-age-hours N    допустимый возраст последней копии (по умолчанию 24)
#   --pattern GLOB       шаблон имён; по умолчанию tar.gz, tgz, gz, sql, zip, bz2
#   --top N              сколько последних копий показать (по умолчанию 20)
#   --limit N            общий лимит строк вывода (по умолчанию 200)
#
# Пример:
#   ./backup-check.sh --dir /home/bitrix/backup --max-age-hours 26
#
# Допущения: GNU find/stat; поиск ограничен глубиной 2, чтобы не обходить
# весь диск; каталог указывает пользователь (угадывать запрещено).
# Утилиты: find, stat, awk, sort, head.
#
set -u -o pipefail

DIR=""
MAX_AGE=24
PATTERNS=("*.tar.gz" "*.tgz" "*.gz" "*.sql" "*.zip" "*.bz2")
PATTERN_SET=0
TOP=20
LIMIT=200

usage() { sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'; }

while [ $# -gt 0 ]; do
    case "$1" in
        --dir)           DIR="${2:-}"; shift 2 ;;
        --max-age-hours) MAX_AGE="${2:-24}"; shift 2 ;;
        --pattern)       if [ "$PATTERN_SET" -eq 0 ]; then PATTERNS=(); PATTERN_SET=1; fi
                         PATTERNS+=("${2:-}"); shift 2 ;;
        --top)           TOP="${2:-20}"; shift 2 ;;
        --limit)         LIMIT="${2:-200}"; shift 2 ;;
        -h|--help)       usage; exit 0 ;;
        *) echo "неизвестный параметр: $1" >&2; usage >&2; exit 1 ;;
    esac
done

[ -n "$DIR" ] || { echo "не задан --dir: укажите каталог резервных копий" >&2; exit 1; }
[ -d "$DIR" ] || { echo "каталог не найден: $DIR" >&2; exit 1; }

tmpfile=$(mktemp /dev/shm/backup-check.XXXXXX 2>/dev/null || mktemp)
trap 'rm -f "$tmpfile"' EXIT

# Собираем найденные файлы с временем и размером
for p in "${PATTERNS[@]}"; do
    find "$DIR" -maxdepth 2 -type f -name "$p" -printf '%T@\t%s\t%p\n' 2>/dev/null >> "$tmpfile" || true
done

if [ ! -s "$tmpfile" ]; then
    echo "в $DIR копии по шаблонам ${PATTERNS[*]} не найдены"
    echo "проверьте шаблон (--pattern) и глубину поиска"
    exit 2
fi

now=$(date +%s)
echo "каталог: $DIR"
echo "порог возраста: ${MAX_AGE}ч"
echo ""

echo "== Последние копии: возраст(ч), размер, файл =="
sort -k1,1nr "$tmpfile" | head -n "$TOP" | awk -F'\t' -v now="$now" '
{
    age = (now - $1) / 3600
    size = $2
    unit = "B"
    if (size > 1073741824) { size = size / 1073741824; unit = "G" }
    else if (size > 1048576) { size = size / 1048576; unit = "M" }
    else if (size > 1024) { size = size / 1024; unit = "K" }
    printf "%.1f\t%.1f%s\t%s\n", age, size, unit, $3
}'

newest=$(sort -k1,1nr "$tmpfile" | head -n 1 | cut -f1)
count=$(wc -l < "$tmpfile" | tr -d ' ')
total=$(awk -F'\t' '{ s += $2 } END { printf "%.1f", s / 1073741824 }' "$tmpfile")
age_hours=$(awk -v now="$now" -v t="$newest" 'BEGIN { printf "%.1f", (now - t) / 3600 }')

echo ""
echo "всего копий: $count, суммарно: ${total}G, возраст последней: ${age_hours}ч"

if awk -v a="$age_hours" -v m="$MAX_AGE" 'BEGIN { exit !(a > m) }'; then
    echo "ПРЕДУПРЕЖДЕНИЕ: последняя копия старше порога ${MAX_AGE}ч"
    exit 3
fi
echo "последняя копия свежее порога"
exit 0
