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

    const OS_OPTIONS = [
        'CentOS 7 (BitrixVM)',
        'CentOS 9 (BitrixVM)',
        'Ubuntu 22.04',
        'Ubuntu 24.04',
        'Windows 10',
        'Windows Server'
    ];

    const MYSQL_VERSIONS = ['5.7', '8.0', '8.4'];

    /** Роли, у которых есть сайт и веб-сервер. */
    const WEB_ROLES = ['web'];

    /** Роли, у которых может стоять MySQL/Percona: db и её реплики. */
    const DB_ROLES = ['db', 'master', 'slave'];

    const GROUPS = [
        {
            key: 'general',
            title: 'Основное',
            description: 'Что это за хост и какие у него роли'
        },
        {
            key: 'ssh',
            title: 'Доступ по SSH',
            description: 'Как агент подключится; пароль и содержимое ключа сюда не вводятся'
        },
        {
            key: 'web',
            title: 'Сайт и nginx',
            description: 'Адрес площадки и входной веб-сервер; показывается у серверов с ролью web'
        },
        {
            key: 'apache',
            title: 'Apache и PHP',
            description: 'Что стоит за nginx и где искать ошибки PHP'
        },
        {
            key: 'logs',
            title: 'Логи и ротация',
            description: 'Как называются сегодняшний, вчерашний и архивный файлы'
        },
        {
            key: 'mysql',
            title: 'MySQL / Percona',
            description: 'Версия, диагностика и доступ клиента; показывается у серверов с ролью базы (db, master, slave)'
        },
        {
            key: 'bitrix',
            title: 'Bitrix',
            description: 'Данные площадки Bitrix'
        },
        {
            key: 'other',
            title: 'Прочее',
            description: 'Свободный комментарий'
        }
    ];

    const FIELDS = [
        {
            key: 'fqdn',
            yaml: 'fqdn',
            label: 'FQDN',
            group: 'general',
            example: 'srv-pd-tst-dca.dixy.local',
            hint: 'Полное имя хоста, которое резолвится в DNS',
            wide: true,
            checkHost: true
        },
        { key: 'roles', yaml: 'roles', label: 'Роли', group: 'general', kind: 'roles' },
        {
            key: 'os',
            yaml: 'os',
            label: 'ОС',
            group: 'general',
            kind: 'radio',
            options: OS_OPTIONS,
            default: 'CentOS 9 (BitrixVM)',
            hint: 'Если системы нет в списке, выберите «Другая»',
            wide: true
        },
        {
            key: 'sshUser',
            yaml: 'ssh_user',
            label: 'SSH-пользователь',
            group: 'ssh',
            example: 'opsagent',
            hint: 'Учётка на сервере; пароль не вводится'
        },
        {
            key: 'sshPort',
            yaml: 'ssh_port',
            label: 'SSH-порт',
            group: 'ssh',
            example: '22',
            hint: 'Обычно 22'
        },
        {
            key: 'sshKeyPath',
            yaml: 'ssh_key_path',
            label: 'Где живёт ключ',
            group: 'ssh',
            example: 'ssh-agent или C:\\Users\\you\\.ssh\\id_ed25519',
            hint: 'Место хранения ключа, а не сам ключ',
            wide: true
        },
        {
            key: 'siteUrl',
            yaml: 'site_url',
            label: 'URL сайта',
            group: 'web',
            example: 'https://dixy.ru',
            hint: 'Полный адрес с https://',
            wide: true,
            requiresRoles: WEB_ROLES,
            rolesHint: 'Поле показывается у серверов с ролью web'
        },
        {
            key: 'nginxAccess',
            yaml: 'nginx_access',
            label: 'nginx access log',
            group: 'web',
            kind: 'logs-default',
            wide: true,
            options: ['/var/log/nginx/access.log'],
            example: '/var/log/nginx/access.log',
            default: '/var/log/nginx/access.log',
            defaultOnMissing: true,
            hint: 'Стандартный путь BitrixVM'
        },
        {
            key: 'nginxError',
            yaml: 'nginx_error',
            label: 'nginx error log',
            group: 'web',
            kind: 'logs-default',
            wide: true,
            options: ['/var/log/nginx/error.log'],
            example: '/var/log/nginx/error.log',
            default: '/var/log/nginx/error.log',
            defaultOnMissing: true,
            hint: 'Стандартный путь BitrixVM'
        },
        {
            key: 'nginxFormat',
            yaml: 'nginx_log_format',
            label: 'Формат access-лога nginx',
            group: 'web',
            example: 'main: $remote_addr ... $request_time $upstream_response_time',
            hint: 'Нужны $request_time и $upstream_response_time; иначе время запроса не посчитать',
            wide: true
        },
        {
            key: 'modPhp',
            yaml: 'mod_php',
            label: 'PHP работает как Apache mod_php',
            group: 'apache',
            kind: 'boolean',
            options: ['да', 'нет']
        },
        {
            key: 'apacheAccess',
            yaml: 'apache_access',
            label: 'Apache access log',
            group: 'apache',
            example: '/var/log/httpd/access_log'
        },
        {
            key: 'apacheError',
            yaml: 'apache_error',
            label: 'Apache error log',
            group: 'apache',
            example: '/var/log/httpd/error_log'
        },
        {
            key: 'apacheFormat',
            yaml: 'apache_log_format',
            label: 'Формат Apache LogFormat',
            group: 'apache',
            example: 'combined с %D (время обработки в микросекундах)',
            hint: 'Нужны %D или %T — время обработки',
            wide: true
        },
        {
            key: 'phpError',
            yaml: 'php_error',
            label: 'PHP error log',
            group: 'apache',
            kind: 'logs-default',
            wide: true,
            options: ['/var/log/php/exception.log'],
            example: '/var/log/php/exception.log',
            default: '/var/log/php/exception.log',
            defaultOnMissing: true,
            hint: 'Стандартный путь BitrixVM'
        },
        {
            key: 'logRotation',
            yaml: 'log_rotation',
            label: 'Схема ротации логов',
            group: 'logs',
            example: 'access.log / access.log-YYYYMMDD / access.log-YYYYMMDD.gz',
            hint: 'Сегодняшний и вчерашний файлы; остальное — .gz-архив',
            wide: true
        },
        {
            key: 'extraLogs',
            yaml: 'extra_logs',
            label: 'Дополнительные логи',
            group: 'logs',
            kind: 'logs',
            hint: 'Например, php-fpm или cron. Пусто — дополнительных логов нет',
            wide: true
        },
        {
            key: 'mysqlVersion',
            yaml: 'mysql_version',
            label: 'Версия MySQL/Percona',
            group: 'mysql',
            kind: 'version',
            options: MYSQL_VERSIONS,
            default: '8.0',
            requiresRoles: DB_ROLES
        },
        {
            key: 'performanceSchema',
            yaml: 'performance_schema',
            label: 'performance_schema (сбор диагностики)',
            group: 'mysql',
            kind: 'onoff',
            options: ['ON', 'OFF'],
            hint: 'SQL-переменная performance_schema: включён ли сбор диагностики',
            requiresRoles: DB_ROLES
        },
        {
            key: 'mysqlSlow',
            yaml: 'mysql_slow',
            label: 'MySQL slow log',
            group: 'mysql',
            example: '/var/log/mysql/slow.log',
            hint: 'Путь или «определять через SHOW VARIABLES LIKE slow_query_log_file»',
            requiresRoles: DB_ROLES
        },
        {
            key: 'mysqlOptionsFile',
            yaml: 'mysql_options_file',
            label: 'Файл доступа к MySQL (my.cnf)',
            group: 'mysql',
            example: '~/.ops-agent.my.cnf',
            hint: 'Логин и пароль только на чтение, права 600; сам пароль в реестр не пишется',
            wide: true,
            requiresRoles: DB_ROLES
        },
        { key: 'backupDir', yaml: 'backup_dir', label: 'Каталог резервных копий', group: 'bitrix', example: '/backup/example' },
        {
            key: 'cronSource',
            yaml: 'cron_source',
            label: 'Источник cron',
            group: 'bitrix',
            example: 'bitrix / /etc/cron.d',
            hint: 'Пользователь и файлы cron'
        },
        {
            key: 'tablePrefix',
            yaml: 'table_prefix',
            label: 'Префикс таблиц Bitrix',
            group: 'bitrix',
            example: 'b_',
            hint: 'Обычно b_'
        },
        { key: 'notes', yaml: 'notes', label: 'Примечания', group: 'other', kind: 'textarea', example: 'Пара с db02, основная площадка', wide: true }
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

    function hasRole(roles, role) {
        return Array.isArray(roles) && roles.includes(role);
    }

    /**
     * Поле с `requiresRoles` показывается, только если у сервера есть одна из этих
     * ролей. Пока роли не выбраны вообще, показываем всё: иначе поля исчезают раньше,
     * чем пользователь дойдёт до ролей.
     */
    function fieldVisible(field, roles) {
        if (!field || !Array.isArray(field.requiresRoles) || field.requiresRoles.length === 0) return true;
        if (!Array.isArray(roles) || roles.length === 0) return true;
        return field.requiresRoles.some((role) => hasRole(roles, role));
    }

    function groupVisible(groupKey, roles) {
        return FIELDS.some((field) => field.group === groupKey && fieldVisible(field, roles));
    }

    function visibleFields(roles) {
        return FIELDS.filter((field) => fieldVisible(field, roles));
    }

    function defaultFields(withDefaults) {
        const fields = {};
        for (const field of FIELDS) {
            if (field.kind === 'roles') fields[field.key] = null;
            else if (field.kind === 'logs') fields[field.key] = [];
            else if (withDefaults && Object.prototype.hasOwnProperty.call(field, 'default')) fields[field.key] = field.default;
            else fields[field.key] = todoFor(field);
        }
        return fields;
    }

    function emptyServer() {
        return { name: '', roles: null, fields: defaultFields(true), extra: [] };
    }

    function splitLogLine(text) {
        const raw = String(text == null ? '' : text).trim();
        const index = raw.indexOf('=');
        if (index === -1) return { label: raw, path: '' };
        return { label: raw.slice(0, index).trim(), path: raw.slice(index + 1).trim() };
    }

    function formatLogLine(item) {
        return `${item.label} = ${item.path}`;
    }

    function normalizeLogs(value) {
        if (!Array.isArray(value)) return [];
        return value
            .map((item) => {
                if (item && typeof item === 'object') {
                    return { label: String(item.label == null ? '' : item.label).trim(), path: String(item.path == null ? '' : item.path).trim() };
                }
                return splitLogLine(item);
            })
            .filter((item) => item.label !== '' || item.path !== '');
    }

    function splitSsh(value) {
        const fields = {
            sshUser: todoFor(fieldByKey('sshUser')),
            sshPort: todoFor(fieldByKey('sshPort')),
            sshKeyPath: todoFor(fieldByKey('sshKeyPath'))
        };
        const raw = String(value == null ? '' : value).trim();
        if (raw === '' || isTodo(raw)) return fields;
        let parts = raw
            .split(/\s+\/\s+/)
            .map((part) => part.trim())
            .filter(Boolean);
        if (parts.length === 1) {
            parts = raw
                .split('/')
                .map((part) => part.trim())
                .filter(Boolean);
        }
        if (parts[0] && !isTodo(parts[0])) fields.sshUser = parts[0];
        if (parts.length === 2 && parts[1] && !isTodo(parts[1])) {
            if (/^\d+$/.test(parts[1])) fields.sshPort = parts[1];
            else fields.sshKeyPath = parts[1];
        }
        if (parts.length > 2) {
            if (parts[1] && !isTodo(parts[1])) fields.sshPort = parts[1];
            const key = parts.slice(2).join(' / ');
            if (key && !isTodo(key)) fields.sshKeyPath = key;
        }
        return fields;
    }

    return {
        ROLES,
        OS_OPTIONS,
        MYSQL_VERSIONS,
        WEB_ROLES,
        DB_ROLES,
        GROUPS,
        FIELDS,
        TODO_PREFIX,
        isTodo,
        todoFor,
        fieldByKey,
        fieldByYaml,
        hasRole,
        fieldVisible,
        groupVisible,
        visibleFields,
        defaultFields,
        emptyServer,
        splitLogLine,
        formatLogLine,
        normalizeLogs,
        splitSsh
    };
});
