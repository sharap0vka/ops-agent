#!/usr/bin/env bash
#
# site-check.sh — доступность сайта Bitrix и время ответа.
#
# Назначение: проверить, что сайт отвечает, и снять тайминги до соединения,
# первого байта и полного ответа. Запросы только на чтение (GET/HEAD).
#
# Параметры:
#   --url URL      адрес для проверки; параметр можно повторять
#   --timeout N    таймаут запроса в секундах (по умолчанию 10)
#   --head         использовать HEAD вместо GET (не тянет тело)
#
# Пример:
#   ./site-check.sh --url https://example.ru/ --url https://example.ru/bitrix/admin/ --timeout 15
#
# Допущения: curl установлен; проверка идёт с самого сервера (внешний DNS и
# прокси могут отличаться); 3xx не считается ошибкой, но показывается кодом.
# Утилиты: curl.
#
set -u -o pipefail

URLS=()
TIMEOUT=10
METHOD="GET"

usage() { sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; }

while [ $# -gt 0 ]; do
    case "$1" in
        --url)     URLS+=("${2:-}"); shift 2 ;;
        --timeout) TIMEOUT="${2:-10}"; shift 2 ;;
        --head)    METHOD="HEAD"; shift ;;
        -h|--help) usage; exit 0 ;;
        *) echo "неизвестный параметр: $1" >&2; usage >&2; exit 1 ;;
    esac
done

[ "${#URLS[@]}" -gt 0 ] || { echo "не задан --url" >&2; exit 1; }

if ! command -v curl >/dev/null 2>&1; then
    echo "curl не установлен: проверка доступности невозможна" >&2
    exit 2
fi

echo "проверок: ${#URLS[@]}, таймаут: ${TIMEOUT}с, метод: $METHOD"
echo ""
echo -e "код\tсоединение_с\tпервый_байт_с\tвсего_с\tразмер_байт\tURL"

fail=0
for u in "${URLS[@]}"; do
    if [ "$METHOD" = "HEAD" ]; then
        result=$(curl -sS -I -o /dev/null --max-time "$TIMEOUT" \
            -A 'ops-agent/1.0 (read-only check)' \
            -w '%{http_code}\t%{time_connect}\t%{time_starttransfer}\t%{time_total}\t%{size_download}' "$u" 2>&1)
    else
        result=$(curl -sS -o /dev/null --max-time "$TIMEOUT" \
            -A 'ops-agent/1.0 (read-only check)' \
            -w '%{http_code}\t%{time_connect}\t%{time_starttransfer}\t%{time_total}\t%{size_download}' "$u" 2>&1)
    fi
    printf '%s\t%s\n' "$result" "$u"

    code=$(printf '%s' "$result" | awk -F'\t' '{ print $1 }')
    case "$code" in
        000|5*|"") fail=1 ;;
    esac
done

echo ""
if [ "$fail" -ne 0 ]; then
    echo "есть сайты с ошибкой (5xx или нет ответа)"
    exit 3
fi
echo "все проверенные адреса отвечают без 5xx"
exit 0
