'use strict';

// Keep in sync with frontend/i18n.ts supportedLngs.
const supportedLanguages = new Set([
    'en',
    'es',
    'el',
    'jp',
    'ua',
    'de',
    'it',
    'fr',
    'ru',
    'tr',
    'ko',
    'vi',
    'ar',
    'nl',
    'ro',
    'zh',
    'pt',
    'id',
    'no',
    'fi',
    'da',
    'sv',
    'pl',
    'bg',
    'sl',
]);

function nativeUserDefaults(env = process.env) {
    const language = supportedLanguages.has(env.TUDUDI_USER_LANGUAGE)
        ? env.TUDUDI_USER_LANGUAGE
        : 'en';
    let timezone = env.TUDUDI_USER_TIMEZONE || 'UTC';
    try {
        new Intl.DateTimeFormat('en', { timeZone: timezone }).format();
    } catch {
        timezone = 'UTC';
    }
    return { language, timezone };
}

module.exports = { nativeUserDefaults };
