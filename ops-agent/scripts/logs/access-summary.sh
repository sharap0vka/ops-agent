#!/usr/bin/env bash
#
# access-summary.sh — компактная сводка по access-логу nginx или Apache.
#
# Назначение: показать распределение кодов, топ URL по 5xx, клиентов,
# распределение 5xx по минутам и самые медленные URL, не выгружая сырой лог.
#
# Параметры:
#   --kind nginx|apache   формат лога (по умолчанию nginx)
#   --log PATH            путь к access-логу (обязателен)
#   --minutes N           окно по времени (альтернатива --lines)
#   --lines N             взять последние N строк
#   --limit N             общий лимит строк вывода (по умолчанию 200)
#   --top N               размер топ-списков (по умолчанию 20)
#
# Пример:
#   ./access-summary.sh --kind apache --log /var/log/httpd/access_log --minutes 120
#
# Допущения:
#   - nginx: combined log, необязательное поле $request_time в конце строки (секунды);
#   - apache: common/combined log, необязательное поле %D в конце строки (микросекунды);
#   - время в логе — локальное время сервера (без учёта смещения из строки).
# Утилиты: awk, sort, uniq, head, tail, mktemp.
#
set -u -o pipefail

KIND=nginx
LOG=""
MINUTES=""
LINES=0
LIMIT=200
TOP=20

usage() {
    sed -n '2,24p' "$0" | sed 's/^# \{0,1\}//'
}

while [ $# -gt 0 ]; do
    case "$1" in
        --kind)    KIND="${2:-}"; shift 2 ;;
        --log)     LOG="${2:-}"; shift 2 ;;
        --minutes) MINUTES="${2:-}"; shift 2 ;;
        --lines)   LINES="${2:-0}"; shift 2 ;;
        --limit)   LIMIT="${2:-200}"; shift 2 ;;
        --top)     TOP="${2:-20}"; shift 2 ;;
        -h|--help) usage; exit 0 ;;
        *) echo "неизвестный параметр: $1" >&2; usage >&2; exit 1 ;;
    esac
done

[ -n "$LOG" ] || { echo "не задан --log" >&2; exit 1; }
[ -r "$LOG" ] || { echo "лог не читается: $LOG" >&2; exit 1; }
case "$KIND" in nginx|apache) ;; *) echo "--kind только nginx или apache" >&2; exit 2 ;; esac

first_line=$(timeout 10 awk 'NF>0 { print; exit }' "$LOG")
if [ -z "$first_line" ]; then
    echo "лог пуст: $LOG" >&2
    exit 2
fi

fields=$(printf '%s\n' "$first_line" | awk '{ print NF }')
if [ "$KIND" = "nginx" ] && [ "$fields" -lt 9 ]; then
    echo "формат не распознан: ожидался nginx combined (полей >= 9, получено $fields)." >&2
    echo "Покажите директиву log_format из конфига nginx." >&2
    exit 2
fi
if [ "$KIND" = "apache" ] && { [ "$fields" -lt 7 ] || [ "$fields" -gt 20 ]; }; then
    echo "формат не распознан: ожидался apache common/combined (7..20 полей, получено $fields)." >&2
    echo "Покажите директиву LogFormat из конфигурации Apache." >&2
    exit 2
fi

now=$(date +%s)
if [ -n "$MINUTES" ]; then
    case "$MINUTES" in ''|*[!0-9]*) echo "--minutes: нужно число" >&2; exit 1 ;; esac
    cutoff=$(( now - MINUTES * 60 ))
else
    cutoff=0
fi

tmpdir=$(mktemp -d /dev/shm/access-summary.XXXXXX 2>/dev/null || mktemp -d)
trap 'rm -rf "$tmpdir"' EXIT

feed() {
    if [ "$LINES" -gt 0 ]; then tail -n "$LINES" "$LOG"; else awk '{ print }' "$LOG"; fi
}

feed | sed '1s/^\xEF\xBB\xBF//' | awk -v kind="$KIND" -v cutoff="$cutoff" -v out="$tmpdir" '
function epoch(dt,    d, m, y, hh, mm, ss, mon) {
    mon = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec"; split(mon, M, " ")
    m = 0
    for (i = 1; i <= 12; i++) if (M[i] == substr(dt, 4, 3)) m = i
    if (m == 0) return -1
    d = substr(dt, 1, 2) + 0; y = substr(dt, 8, 4) + 0
    hh = substr(dt, 13, 2) + 0; mm = substr(dt, 16, 2) + 0; ss = substr(dt, 19, 2) + 0
    return mktime(y " " m " " d " " hh " " mm " " ss)
}
NF >= 7 {
    ts = substr($4, 2)
    t = epoch(ts)
    if (cutoff > 0 && (t < 0 || t < cutoff)) next
    status = $9 + 0
    url = $7
    sub(/\?.*$/, "", url)
    if (url == "" ) next
    ip = $1

    cls = int(status / 100) "xx"
    print cls, 1 >> (out "/codes.txt")
    if (status >= 500) {
        print url, 1 >> (out "/url5xx.txt")
        print substr(ts, 13, 5), 1 >> (out "/min5xx.txt")
    }
    print ip, 1 >> (out "/ips.txt")

    dur = $(NF)
    if (kind == "apache") { if (dur ~ /^[0-9]+$/) dur = dur / 1000000; else dur = "" }
    else { if (dur == "-") dur = "" ; if (dur != "" && dur !~ /^[0-9.]+$/) dur = "" }
    if (dur != "") print url, dur >> (out "/url-time.txt")
}'

section() { echo "== $1 =="; }

section "Классы кодов"
if [ -s "$tmpdir/codes.txt" ]; then
    awk '{ c[$1] += $2 } END { for (k in c) printf "%s\t%d\n", k, c[k] }' "$tmpdir/codes.txt" |
        sort | head -n "$TOP"
else
    echo "нет строк за выбранный период"
fi

section "Топ URL по 5xx"
if [ -s "$tmpdir/url5xx.txt" ]; then
    awk '{ c[$1] += $2 } END { for (k in c) printf "%d\t%s\n", c[k], k }' "$tmpdir/url5xx.txt" |
        sort -k1,1nr | head -n "$TOP"
else
    echo "5xx не найдены"
fi

section "5xx по минутам"
if [ -s "$tmpdir/min5xx.txt" ]; then
    awk '{ c[$1] += $2 } END { for (k in c) printf "%s\t%d\n", k, c[k] }' "$tmpdir/min5xx.txt" |
        sort | head -n "$TOP"
else
    echo "5xx не найдены"
fi

section "Топ клиентских IP"
if [ -s "$tmpdir/ips.txt" ]; then
    awk '{ c[$1] += $2 } END { for (k in c) printf "%d\t%s\n", c[k], k }' "$tmpdir/ips.txt" |
        sort -k1,1nr | head -n 10
else
    echo "нет данных"
fi

section "Самые медленные URL (среднее по времени обработки)"
if [ -s "$tmpdir/url-time.txt" ]; then
    awk '{ s[$1] += $2; n[$1] += 1; if ($2 > m[$1]) m[$1] = $2 }
         END { for (k in s) printf "%.3f\t%d\t%.3f\t%s\n", s[k] / n[k], n[k], m[k], k }' "$tmpdir/url-time.txt" |
        sort -k1,1nr | head -n "$TOP"
else
    echo "в логе нет поля времени обработки (nginx \$request_time или apache %D)"
fi

exit 0
