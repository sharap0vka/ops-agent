#!/usr/bin/env bash
#
# slow-requests.sh — какие URL тормозят: среднее, p95 и количество.
#
# Назначение: найти медленные URL по полю времени обработки, не выгружая лог.
#
# Параметры:
#   --kind nginx|apache   формат лога (по умолчанию nginx)
#   --log PATH            путь к access-логу (обязателен)
#   --minutes N           окно по времени; --lines N — последние N строк
#   --top N               размер топ-списка (по умолчанию 20)
#   --slow-ms N           порог «долгого» запроса в мс (по умолчанию 1000)
#   --limit N             общий лимит строк вывода (по умолчанию 200)
#
# Пример:
#   ./slow-requests.sh --kind apache --log /var/log/httpd/access_log --minutes 60 --slow-ms 500
#
# Допущения: nginx — $request_time в секундах в конце строки; apache — %D в
# микросекундах в конце строки; p95 считается по гистограмме с шагом 50 мс,
# поэтому может отличаться от точного значения не более чем на шаг.
# Утилиты: awk, sort, head, tail, mktemp.
#
set -u -o pipefail

KIND=nginx
LOG=""
MINUTES=""
LINES=0
TOP=20
SLOW_MS=1000
LIMIT=200

usage() { sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'; }

while [ $# -gt 0 ]; do
    case "$1" in
        --kind)    KIND="${2:-}"; shift 2 ;;
        --log)     LOG="${2:-}"; shift 2 ;;
        --minutes) MINUTES="${2:-}"; shift 2 ;;
        --lines)   LINES="${2:-0}"; shift 2 ;;
        --top)     TOP="${2:-20}"; shift 2 ;;
        --slow-ms) SLOW_MS="${2:-1000}"; shift 2 ;;
        --limit)   LIMIT="${2:-200}"; shift 2 ;;
        -h|--help) usage; exit 0 ;;
        *) echo "неизвестный параметр: $1" >&2; usage >&2; exit 1 ;;
    esac
done

[ -n "$LOG" ] || { echo "не задан --log" >&2; exit 1; }
[ -r "$LOG" ] || { echo "лог не читается: $LOG" >&2; exit 1; }
case "$KIND" in nginx|apache) ;; *) echo "--kind только nginx или apache" >&2; exit 2 ;; esac

cutoff=0
if [ -n "$MINUTES" ]; then
    case "$MINUTES" in ''|*[!0-9]*) echo "--minutes: нужно число" >&2; exit 1 ;; esac
    cutoff=$(( $(date +%s) - MINUTES * 60 ))
fi

tmpdir=$(mktemp -d /dev/shm/slow-req.XXXXXX 2>/dev/null || mktemp -d)
trap 'rm -rf "$tmpdir"' EXIT

if [ "$LINES" -gt 0 ]; then
    tail -n "$LINES" "$LOG" > "$tmpdir/in.txt" || exit 1
else
    awk '{ print }' "$LOG" > "$tmpdir/in.txt" || exit 1
fi

if [ ! -s "$tmpdir/in.txt" ]; then
    echo "лог пуст: $LOG" >&2
    exit 2
fi

sed -i '1s/^\xEF\xBB\xBF//' "$tmpdir/in.txt" 2>/dev/null || true

awk -v kind="$KIND" -v cutoff="$cutoff" -v slow_ms="$SLOW_MS" -v out="$tmpdir" '
function epoch(dt,    d, m, y, hh, mm, ss, mon) {
    mon = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec"; split(mon, MN, " ")
    m = 0
    for (i = 1; i <= 12; i++) if (MN[i] == substr(dt, 4, 3)) m = i
    if (m == 0) return -1
    d = substr(dt, 1, 2) + 0; y = substr(dt, 8, 4) + 0
    hh = substr(dt, 13, 2) + 0; mm = substr(dt, 16, 2) + 0; ss = substr(dt, 19, 2) + 0
    return mktime(y " " m " " d " " hh " " mm " " ss)
}
NF >= 7 {
    if (cutoff > 0) {
        t = epoch(substr($4, 2))
        if (t < 0 || t < cutoff) next
    }
    url = $7
    sub(/\?.*$/, "", url)
    dur = $(NF)
    if (kind == "apache") {
        if (dur !~ /^[0-9]+$/) next
        dar = dur / 1000000
    } else {
        if (dur == "-" || dur !~ /^[0-9.]+$/) next
        dar = dur + 0
    }
    n[url]++
    sum[url] += dar
    if (dar > max[url]) max[url] = dar
    b = int(dar / 0.05); if (b > 599) b = 599
    hist[url, b]++
    if (dar * 1000 >= slow_ms) slow[url]++
    total++
}
END {
    printf "строк с временем обработки: %d\nпорог долгого запроса: %d мс\n", total, slow_ms > (out "/meta.txt")
    for (u in n) {
        printf "%.1f\t%d\t%.1f\t%s\n", (sum[u] / n[u]) * 1000, n[u], max[u] * 1000, u > (out "/avg.txt")

        need = n[u] * 0.95; cum = 0; p95 = 0
        for (i = 0; i < 600; i++) {
            key = u SUBSEP i
            if (!(key in hist)) continue
            cum += hist[key]
            if (cum >= need) { p95 = (i + 1) * 50; break }
        }
        printf "%.0f\t%d\t%s\n", p95, n[u], u > (out "/p95.txt")

        if (u in slow) printf "%d\t%d\t%s\n", slow[u], n[u], u > (out "/slow.txt")
    }
}' "$tmpdir/in.txt"

[ -f "$tmpdir/meta.txt" ] && head -n 3 "$tmpdir/meta.txt"
echo ""

echo "== Топ URL по среднему времени: мс, запросов, максимум =="
if [ -s "$tmpdir/avg.txt" ]; then
    sort -k1,1nr "$tmpdir/avg.txt" | head -n "$TOP"
else
    echo "в логе нет поля времени обработки (nginx \$request_time или apache %D)"
fi

echo ""
echo "== Топ URL по p95: мс, запросов =="
if [ -s "$tmpdir/p95.txt" ]; then
    sort -k1,1nr "$tmpdir/p95.txt" | head -n "$TOP"
else
    echo "нет данных"
fi

echo ""
echo "== URL с долгими запросами: долгих, всего =="
if [ -s "$tmpdir/slow.txt" ]; then
    sort -k1,1nr "$tmpdir/slow.txt" | head -n "$TOP"
else
    echo "долгих запросов не найдено"
fi

exit 0
