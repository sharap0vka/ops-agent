(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.OpsDiff = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    function splitLines(text) {
        return String(text == null ? '' : text).replace(/\r\n/g, '\n').split('\n');
    }

    function diffLines(oldText, newText) {
        const left = splitLines(oldText);
        const right = splitLines(newText);
        const rows = left.length;
        const cols = right.length;
        const table = Array.from({ length: rows + 1 }, () => new Uint32Array(cols + 1));
        for (let i = rows - 1; i >= 0; i -= 1) {
            for (let j = cols - 1; j >= 0; j -= 1) {
                table[i][j] = left[i] === right[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
            }
        }
        const result = [];
        let i = 0;
        let j = 0;
        while (i < rows && j < cols) {
            if (left[i] === right[j]) {
                result.push({ type: 'same', text: left[i], oldLine: i + 1, newLine: j + 1 });
                i += 1;
                j += 1;
            } else if (table[i + 1][j] >= table[i][j + 1]) {
                result.push({ type: 'remove', text: left[i], oldLine: i + 1, newLine: null });
                i += 1;
            } else {
                result.push({ type: 'add', text: right[j], oldLine: null, newLine: j + 1 });
                j += 1;
            }
        }
        while (i < rows) {
            result.push({ type: 'remove', text: left[i], oldLine: i + 1, newLine: null });
            i += 1;
        }
        while (j < cols) {
            result.push({ type: 'add', text: right[j], oldLine: null, newLine: j + 1 });
            j += 1;
        }
        return result;
    }

    function summary(rows) {
        return {
            added: rows.filter((row) => row.type === 'add').length,
            removed: rows.filter((row) => row.type === 'remove').length
        };
    }

    return { diffLines, splitLines, summary };
});
