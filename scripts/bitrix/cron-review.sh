#!/usr/bin/env bash
#
# cron-review.sh — что реально запланировано в cron и таймерах.
#
# Назначение: показать задачи cron из доступных источников и таймеры systemd,
# отдельно отметив то, что прочитать не удалось.
#
# Параметры:
#   --top N     число строк на источник (по умолчанию 30)
#   --limit N   общий лимит строк вывода (по умолчанию 200)
#   --grep S    фильтр по подстроке (например bitrix)
#
# Пример:
#   ./cron-review.sh --grep bitrix
#
# Допущения: скрипт работает под обычной учётной записью без sudo, поэтому
# часть источников может быть недоступна; недоступность показывается явно и
# не выдаётся за отсутствие задач.
# Утилиты: crontab, ls, grep, systemctl, head.
#
set -u -o pipefail

TOP=30
LIMIT=200
FILTER=""

usage() { sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'; }

while [ $# -gt 0 ]; do
    case "$1" in
        --top)   TOP="${2:-30}"; shift 2 ;;
        --limit) LIMIT="${2:-200}"; shift 2 ;;
        --grep)  FILTER="${2:-}"; shift 2 ;;
        -h|--help) usage; exit 0 ;;
        *) echo "неизвестный параметр: $1" >&2; usage >&2; exit 1 ;;
    esac
done

section() { echo ""; echo "== $1 =="; }

print_source() {
    local title="$1" file="$2"
    section "$title: $file"
    if [ ! -e "$file" ]; then
        echo "нет такого файла"
        return
    fi
    if [ ! -r "$file" ]; then
        echo "НЕДОСТУПНО для чтения (нужны права): $file"
        return
    fi
    if [ -n "$FILTER" ]; then
        grep -i -- "$FILTER" "$file" 2>/dev/null | head -n "$TOP" || echo "совпадений нет"
    else
        grep -vE '^\s*(#|$)' "$file" 2>/dev/null | head -n "$TOP" || echo "задач нет"
    fi
}

if command -v crontab >/dev/null 2>&1; then
    section "crontab текущего пользователя"
    if crontab -l >/dev/null 2>&1; then
        if [ -n "$FILTER" ]; then
            crontab -l 2>/dev/null | grep -i -- "$FILTER" | head -n "$TOP"
        else
            crontab -l 2>/dev/null | grep -vE '^\s*(#|$)' | head -n "$TOP"
        fi
    else
        echo "НЕДОСТУПНО: нет прав на crontab -l для текущего пользователя"
    fi
else
    section "crontab текущего пользователя"
    echo "crontab не установлен"
fi

section "/etc/crontab"
if [ -r /etc/crontab ]; then
    if [ -n "$FILTER" ]; then
        grep -i -- "$FILTER" /etc/crontab | head -n "$TOP" || echo "совпадений нет"
    else
        grep -vE '^\s*(#|$)' /etc/crontab | head -n "$TOP"
    fi
else
    echo "НЕДОСТУПНО или отсутствует: /etc/crontab"
fi

section "Файлы в /etc/cron.d"
if [ -d /etc/cron.d ]; then
    for f in /etc/cron.d/*; do
        [ -e "$f" ] || continue
        print_source "cron.d" "$f"
    done
else
    echo "каталог /etc/cron.d отсутствует"
fi

section "Таймеры systemd"
if command -v systemctl >/dev/null 2>&1; then
    systemctl list-timers --no-pager 2>/dev/null | head -n "$TOP" || echo "не удалось получить список таймеров"
else
    echo "systemctl недоступен"
fi

section "Примечание"
echo "Расписание агентов Bitrix проверяется отдельно: SQL bitrix-agents.sql и настройка agents_use_crontab."

exit 0
