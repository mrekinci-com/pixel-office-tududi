import i18n from 'i18next';
import { localizeApiMessage } from '../localizeApiMessage';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const tr = require('../../../public/locales/tr/translation.json');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const en = require('../../../public/locales/en/translation.json');

beforeAll(async () => {
    await i18n.init({
        lng: 'tr',
        resources: { tr: { translation: tr }, en: { translation: en } },
    });
});

test('translates known server messages and preserves already translated messages', () => {
    const fallback = 'İşlem tamamlanamadı';
    expect(localizeApiMessage('Failed to update task.', fallback)).toBe(
        'Görevi güncellemeye çalışırken hata oluştu.'
    );
    expect(localizeApiMessage('Görev güncellenemedi.', fallback)).toBe(
        'Görev güncellenemedi.'
    );
    expect(localizeApiMessage('Unknown English server error', fallback)).toBe(
        fallback
    );
});

test('preserves server detail for English users', async () => {
    await i18n.changeLanguage('en');
    expect(localizeApiMessage('Specific server detail', 'Error')).toBe(
        'Specific server detail'
    );
});
