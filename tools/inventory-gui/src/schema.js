(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OpsSchema = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    /**
     * Схема полей реестра: единственный источник меток, групп и порядка.
     * Порядок массива = порядок строк в блоке сервера в inventory.md.
     */

    const ROLES = ['web', 'db', 'master', 'slave', 'tools'];

    const GROUPS = [
        { key: 'general', title: 'Общее' },
        { key: 'nginx', title: 'nginx' },
        { key: 'apache', title: 'Apache / mod_php' },
        { key: 'mysql', title: 'MySQL' },
        { key: 'bitrix', title: 'Bitrix' },
        { key: 'other', title: 'Прочее' }
    ];

    const FIELDS = [
        { key: 'name', label: 'Имя (hostname/FQDN)', group: 'general', required: true },
        { key: 'roles', label: 'Роли', group: 'general', kind: 'roles' },
        { key: 'os', label: 'ОС', group: 'general' },
        { key: 'ssh', label: 'SSH', group: 'general' },
        { key: 'siteUrl', label: 'URL сайта', group: 'general' },
        { key: 'nginxAccess', label: 'nginx access log', group: 'nginx' },
        { key: 'nginxError', label: 'nginx error log', group: 'nginx' },
        {
            key: 'nginxFormat',
            label: 'nginx log_format (есть ли `$request_time`, `$upstream_response_time`)',
            group: 'nginx'
        },
        { key: 'modPhp', label: 'PHP: работает как Apache mod_php (да / нет)', group: 'apache', kind: 'boolean' },
        { key: 'apacheAccess', label: 'Apache access log', group: 'apache' },
        { key: 'apacheError', label: 'Apache error log', group: 'apache' },
        {
            key: 'apacheFormat',
            label: 'Apache LogFormat (есть ли `%D` или `%T` — время обработки)',
            group: 'apache'
        },
        { key: 'phpError', label: 'PHP error log', group: 'apache' },
        {
            key: 'mysqlSlow',
            label: "MySQL slow log (путь или «определять через `SHOW VARIABLES LIKE 'slow_query_log_file'`»)",
            group: 'mysql'
        },
        { key: 'mysqlVersion', label: 'MySQL/Percona версия', group: 'mysql' },
        { key: 'performanceSchema', label: '`performance_schema`', group: 'mysql', kind: 'onoff' },
        {
            key: 'mysqlOptionsFile',
            label: 'Файл опций клиента MySQL (`$HOME/.ops-agent.my.cnf`, права 600)',
            group: 'mysql'
        },
        { key: 'backupDir', label: 'Каталог резервных копий', group: 'bitrix' },
        { key: 'cronSource', label: 'Источник cron (пользователь / файлы)', group: 'bitrix' },
        { key: 'tablePrefix', label: 'Префикс таблиц Bitrix (обычно `b_`)', group: 'bitrix' },
        { key: 'notes', label: 'Примечания', group: 'other' }
    ];

    const TODO_PREFIX = 'TODO(user)';

    function isTodo(value) {
        return typeof value === 'string' && /^TODO\(user\)/i.test(value.trim());
    }

    function todoFor(field) {
        return `${TODO_PREFIX}: ${field.label}`;
    }

    function fieldByKey(key) {
        return FIELDS.find((field) => field.key === key);
    }

    return { ROLES, GROUPS, FIELDS, TODO_PREFIX, isTodo, todoFor, fieldByKey };
});
