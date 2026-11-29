(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OpsSchema = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    /**
     * Схема реестра: единственный источник меток, групп, порядка и YAML-ключей.
     * Порядок массива = порядок ключей в записи inventory.yaml.
     * `name` — идентичность сервера, отдельное поле формы, в FIELDS не входит.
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
        {
            key: 'fqdn',
            yaml: 'fqdn',
            label: 'FQDN',
            group: 'general',
            hint: 'Если отличается от имени сервера'
        },
        { key: 'roles', yaml: 'roles', label: 'Роли', group: 'general', kind: 'roles' },
        { key: 'os', yaml: 'os', label: 'ОС', group: 'general', hint: 'Например, CentOS 9 / BitrixVM' },
        {
            key: 'ssh',
            yaml: 'ssh',
            label: 'SSH: пользователь / порт / где живёт ключ',
            group: 'general',
            hint: 'Только место хранения ключа, без паролей'
        },
        { key: 'siteUrl', yaml: 'site_url', label: 'URL сайта', group: 'general' },
        { key: 'nginxAccess', yaml: 'nginx_access', label: 'nginx access log', group: 'nginx' },
        { key: 'nginxError', yaml: 'nginx_error', label: 'nginx error log', group: 'nginx' },
        {
            key: 'nginxFormat',
            yaml: 'nginx_log_format',
            label: 'nginx log_format',
            group: 'nginx',
            hint: 'Есть ли $request_time и $upstream_response_time'
        },
        {
            key: 'modPhp',
            yaml: 'mod_php',
            label: 'PHP работает как Apache mod_php',
            group: 'apache',
            kind: 'boolean',
            options: ['да', 'нет']
        },
        { key: 'apacheAccess', yaml: 'apache_access', label: 'Apache access log', group: 'apache' },
        { key: 'apacheError', yaml: 'apache_error', label: 'Apache error log', group: 'apache' },
        {
            key: 'apacheFormat',
            yaml: 'apache_log_format',
            label: 'Apache LogFormat',
            group: 'apache',
            hint: 'Есть ли %D или %T — время обработки'
        },
        { key: 'phpError', yaml: 'php_error', label: 'PHP error log', group: 'apache' },
        {
            key: 'mysqlSlow',
            yaml: 'mysql_slow',
            label: 'MySQL slow log',
            group: 'mysql',
            hint: 'Путь или «определять через SHOW VARIABLES LIKE slow_query_log_file»'
        },
        {
            key: 'mysqlVersion',
            yaml: 'mysql_version',
            label: 'MySQL/Percona версия',
            group: 'mysql',
            kind: 'version'
        },
        {
            key: 'performanceSchema',
            yaml: 'performance_schema',
            label: 'performance_schema',
            group: 'mysql',
            kind: 'onoff',
            options: ['ON', 'OFF']
        },
        {
            key: 'mysqlOptionsFile',
            yaml: 'mysql_options_file',
            label: 'Файл опций клиента MySQL',
            group: 'mysql',
            hint: '$HOME/.ops-agent.my.cnf, права 600'
        },
        { key: 'backupDir', yaml: 'backup_dir', label: 'Каталог резервных копий', group: 'bitrix' },
        { key: 'cronSource', yaml: 'cron_source', label: 'Источник cron', group: 'bitrix', hint: 'Пользователь / файлы' },
        {
            key: 'tablePrefix',
            yaml: 'table_prefix',
            label: 'Префикс таблиц Bitrix',
            group: 'bitrix',
            hint: 'Обычно b_'
        },
        { key: 'notes', yaml: 'notes', label: 'Примечания', group: 'other', kind: 'textarea' }
    ];

    const TODO_PREFIX = 'TODO(user)';

    const YAML_TO_FIELD = Object.fromEntries(FIELDS.map((field) => [field.yaml, field]));
    const KEY_TO_FIELD = Object.fromEntries(FIELDS.map((field) => [field.key, field]));

    function isTodo(value) {
        return typeof value === 'string' && /^TODO\(user\)/i.test(value.trim());
    }

    function todoFor(field) {
        return `${TODO_PREFIX}: ${field.label}`;
    }

    function fieldByKey(key) {
        return KEY_TO_FIELD[key] || null;
    }

    function fieldByYaml(key) {
        return YAML_TO_FIELD[key] || null;
    }

    function defaultFields() {
        const fields = {};
        for (const field of FIELDS) {
            if (field.kind === 'roles') fields[field.key] = null;
            else fields[field.key] = todoFor(field);
        }
        return fields;
    }

    function emptyServer() {
        return { name: '', roles: null, fields: defaultFields(), extra: [] };
    }

    return {
        ROLES,
        GROUPS,
        FIELDS,
        TODO_PREFIX,
        isTodo,
        todoFor,
        fieldByKey,
        fieldByYaml,
        defaultFields,
        emptyServer
    };
});
