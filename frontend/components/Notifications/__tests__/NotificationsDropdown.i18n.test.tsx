import React from 'react';
// Load actual locale resources without changing the application's JSON module configuration.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const tr = require('../../../../public/locales/tr/translation.json');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const en = require('../../../../public/locales/en/translation.json');
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { createInstance } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import NotificationsDropdown from '../NotificationsDropdown';
import { localizeNotification } from '../../../utils/notificationContent';

jest.mock('../../../i18n', () => ({ language: 'tr' }));
const i18n = createInstance();
const originalFetch = global.fetch;
const notification = {
    id: 1,
    type: 'task_overdue',
    title: 'Task is overdue',
    message: 'Stored English',
    level: 'error',
    created_at: '2026-12-18T00:00:00Z',
    data: { taskName: 'Rapor', dueDate: '2026-12-16T00:00:00Z' },
};

beforeAll(async () => {
    await i18n.init({
        lng: 'tr',
        resources: {
            tr: {
                translation: tr,
            },
            en: {
                translation: en,
            },
        },
        interpolation: { escapeValue: false },
    });
});
afterEach(() => {
    global.fetch = originalFetch;
    jest.useRealTimers();
});

it('renders Turkish controls, time and existing notification data, preserving unknown content', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-18T16:00:00Z'));
    global.fetch = jest.fn(async (url) => ({
        ok: true,
        json: async () =>
            String(url).includes('unread-count')
                ? { count: 2 }
                : {
                      notifications: [
                          notification,
                          {
                              ...notification,
                              id: 2,
                              type: 'unknown',
                              title: 'Custom title',
                              message: 'Custom message',
                          },
                      ],
                  },
    })) as jest.Mock;
    render(
        <I18nextProvider i18n={i18n}>
            <MemoryRouter>
                <NotificationsDropdown isDarkMode={false} />
            </MemoryRouter>
        </I18nextProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Bildirimler' }));
    expect(await screen.findByText('Görevin süresi geçti')).toBeInTheDocument();
    expect(
        screen.getByRole('heading', { name: 'Bildirimler' })
    ).toBeInTheDocument();
    expect(screen.getByText('Tümünü okundu işaretle')).toBeInTheDocument();
    expect(
        screen.getByText('"Rapor" görevinin son tarihi 2 gün önceydi')
    ).toBeInTheDocument();
    expect(screen.getAllByText('16 sa önce')).toHaveLength(2);
    expect(screen.getByText('Custom title')).toBeInTheDocument();
    expect(screen.getByText('Custom message')).toBeInTheDocument();
    expect(
        screen.getAllByRole('button', { name: 'Okundu işaretle' })
    ).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Kapat' })).toHaveLength(2);
});

it.each([
    [0, 'Your task "Rapor" was due today'],
    [86400000, 'Your task "Rapor" was due yesterday'],
    [172800000, 'Your task "Rapor" was due 2 days ago'],
    [-1800000, 'Your task "Rapor" is due in less than 1 hour'],
    [-7200000, 'Your task "Rapor" is due in 2 hours'],
    [-86400000, 'Your task "Rapor" is due tomorrow'],
])(
    'matches backend English rounding at %s milliseconds',
    (elapsed, message) => {
        const content = localizeNotification(
            {
                ...notification,
                type: elapsed >= 0 ? 'task_overdue' : 'task_due_soon',
                data: {
                    taskName: 'Rapor',
                    dueDate: new Date(
                        Date.parse(notification.created_at) - elapsed
                    ).toISOString(),
                },
            },
            i18n.getFixedT('en')
        );
        expect(content.message).toBe(message);
    }
);

it('preserves incomplete reminders and localizes deferred tasks and projects', () => {
    const t = i18n.getFixedT('tr');
    expect(localizeNotification({ ...notification, data: {} }, t).message).toBe(
        'Stored English'
    );
    expect(
        localizeNotification(
            {
                ...notification,
                type: 'project_overdue',
                data: {
                    projectName: 'Rapor',
                    dueDate: notification.data.dueDate,
                },
            },
            t
        ).title
    ).toBe('Projenin süresi geçti');
    expect(
        localizeNotification(
            {
                ...notification,
                type: 'task_due_soon',
                data: { taskName: 'Rapor', reason: 'defer_until_reached' },
            },
            t
        ).title
    ).toBe('Görev artık etkin');
});
