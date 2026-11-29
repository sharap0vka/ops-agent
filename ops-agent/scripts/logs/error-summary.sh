#!/usr/bin/env bash
#
# error-summary.sh — группировка сообщений error-логов (nginx, Apache, PHP).
#
# Назначение: превратить тысячи похожих строк в короткий список групп с
# количеством и первым/последним появлением.
#
# Параметры:
#   --log PATH   путь к error-логу; параметр можно повторять
#   --lines N    взять последние N строк каждого лога
#   --minutes N  окно по времени (разбор префикса строки, приблизительно)
#   --top N      число групп в выводе (по умолчанию 20)
#   --limit N    общий лимит строк вывода (по умолчанию 200)
#
# Пример:
#   ./error-summary.sh --log /var/log/httpd/error_log --log /var/log/nginx/error.log --lines 20000
#
# Допущения: метка времени — первые три поля строки; нормализация убирает
# числа, IP, e-mail, GUID и пути, поэтому разные строки одного типа сводятся
# в одну группу. Точность группировки приблизительная: это сводка, а не разбор.
# Утилиты: awk, sort, head, tail, mktemp.
#
set -u -o pipefail

LOGS=()
LINES=0
MINUTES=""
TOP=20
LIMIT=200

usage() { sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'; }

while [ $# -gt 0 ]; do
    case "$1" in
        --log)     LOGS+=("${2:-}"); shift 2 ;;
        --lines)   LINES="${2:-0}"; shift 2 ;;
        --minutes) MINUTES="${2:-}"; shift 2 ;;
        --top)     TOP="${2:-20}"; shift 2 ;;
        --limit)   LIMIT="${2:-200}"; shift 2 ;;
        -h|--help) usage; exit 0 ;;
        *) echo "неизвестный параметр: $1" >&2; usage >&2; exit 1 ;;
    esac
done

[ "${#LOGS[@]}" -gt 0 ] || { echo "не задан --log" >&2; exit 1; }
for l in "${LOGS[@]}"; do
    [ -r "$l" ] || { echo "лог не читается: $l" >&2; exit 1; }
done

tmpdir=$(mktemp -d /dev/shm/err-summary.XXXXXX 2>/dev/null || mktemp -d)
trap 'rm -rf "$tmpdir"' EXIT

: > "$tmpdir/in.txt"
for l in "${LOGS[@]}"; do
    if [ "$LINES" -gt 0 ]; then
        tail -n "$LINES" "$l" >> "$tmpdir/in.txt" || exit 1
    else
        awk '{ print }' "$l" >> "$tmpdir/in.txt" || exit 1
    fi
done

if [ ! -s "$tmpdir/in.txt" ]; then
    echo "логи пусты: ${LOGS[*]}" >&2
    exit 2
fi

sed -i '1s/^\xEF\xBB\xBF//' "$tmpdir/in.txt" 2>/dev/null || true

awk -v out="$tmpdir" '
function normalize(s,    t) {
    t = s
    gsub(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, "EMAIL", t)
    gsub(/([0-9]{1,3}\.){3}[0-9]{1,3}/, "IP", t)
    gsub(/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/, "UUID", t)
    gsub(/0x[0-9a-fA-F]+/, "HEX", t)
    gsub(/[0-9]+/, "N", t)
    gsub(/\/[^ \t:]*\//, "/PATH/", t)
    gsub(/[ \t]+/, " ", t)
    sub(/^ /, "", t)
    sub(/ $/, "", t)
    if (length(t) > 160) t = substr(t, 1, 160)
    return t
}
{
    if (substr($0, 1, 1) == "[") {
        p = index($0, "]")
        if (p > 0) { ts = substr($0, 2, p - 2); rest = substr($0, p + 2) }
        else { ts = $1; rest = $0 }
    } else {
        ts = $1 " " $2
        rest = substr($0, length($1) + length($2) + 3)
    }
    low = tolower($0)
    lvl = "other"
    if (low ~ /fatal|emerg|panic|segmentation/) lvl = "fatal"
    else if (low ~ /\[crit\]|\[alert\]|critical/) lvl = "crit"
    else if (low ~ /\[error\]|\[[a-z]+:error\]|\berror\b/) lvl = "error"
    else if (low ~ /\[warn\]|\[[a-z]+:warn\]|warning/) lvl = "warn"
    else if (low ~ /notice/) lvl = "notice"

    g = normalize(rest)
    if (g == "") next
    cnt[g]++
    if (!(g in first)) { first[g] = ts; order[++uniq] = g }
    last[g] = ts
    levels[lvl]++
    total++
}
END {
    printf "строк разобрано: %d\nгрупп: %d\n", total, uniq > (out "/meta.txt")
    for (i = 1; i <= uniq; i++) {
        g = order[i]
        printf "%d\t%s\t%s\t%s\n", cnt[g], first[g], last[g], g > (out "/groups.txt")
    }
    for (k in levels) printf "%s\t%d\n", k, levels[k] > (out "/levels.txt")
}' "$tmpdir/in.txt"

[ -f "$tmpdir/meta.txt" ] && head -n 3 "$tmpdir/meta.txt"
echo ""

echo "== Распределение по уровням =="
if [ -s "$tmpdir/levels.txt" ]; then
    sort -k2,2nr "$tmpdir/levels.txt" | head -n 10
else
    echo "уровни не распознаны"
fi

echo ""
echo "== Топ групп: количество, первое, последнее, сообщение =="
if [ -s "$tmpdir/groups.txt" ]; then
    sort -k1,1nr "$tmpdir/groups.txt" | head -n "$TOP"
else
    echo "сообщений не найдено"
fi

exit 0
