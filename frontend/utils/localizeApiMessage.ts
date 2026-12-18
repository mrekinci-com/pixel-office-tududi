import i18n from 'i18next';

// API responses are not translated by the server. Match known messages against
// the English catalogue, and use the operation's localized fallback otherwise.
export const localizeApiMessage = (
    message: string,
    fallback: string
): string => {
    if (!i18n.language?.toLowerCase().startsWith('tr'))
        return message || fallback;
    const english = i18n.getResourceBundle('en', 'translation');
    const find = (value: unknown, prefix = ''): string | undefined => {
        if (!value || typeof value !== 'object') return undefined;
        for (const [name, text] of Object.entries(value)) {
            const key = prefix ? `${prefix}.${name}` : name;
            if (text === message && i18n.exists(key, { lng: 'tr' })) return key;
            const nested = find(text, key);
            if (nested) return nested;
        }
        return undefined;
    };
    const key =
        find(english) || find(i18n.getResourceBundle('tr', 'translation'));
    return key ? i18n.t(key, { lng: 'tr' }) : fallback;
};
