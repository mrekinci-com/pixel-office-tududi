/* global require, test, expect */
/* eslint-disable @typescript-eslint/no-require-imports */
const { check, references } = require('../../scripts/i18n-check');

test('all frontend translation keys exist in Turkish and English', () => {
    expect(check()).toEqual([]);
});

test('includes account panels and touch terminal runtime keys', () => {
    const keys = references().map(({ key }) => key);
    expect(keys).toEqual(
        expect.arrayContaining([
            'accounts.credentialsError',
            'accounts.changeError',
            'terminal.accounts.restart',
            'terminal.mobile.keyEscape',
            'terminal.mobile.keyCtrlEnd',
        ])
    );
});
