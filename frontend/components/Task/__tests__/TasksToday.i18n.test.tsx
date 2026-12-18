import React from 'react';
import { render, screen } from '@testing-library/react';
import i18n from 'i18next';
import { I18nextProvider } from 'react-i18next';
import TasksToday from '../TasksToday';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const tr = require('../../../../public/locales/tr/translation.json');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const en = require('../../../../public/locales/en/translation.json');
jest.mock('../../../i18n', () => ({
    __esModule: true,
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    default: require('i18next'),
}));
jest.mock('../../../utils/tasksService', () => ({
    fetchTasks: jest.fn(async () => ({
        tasks: [],
        metrics: { weekly_completions: [], total_open_tasks: 0 },
    })),
}));
jest.mock('../../../utils/projectsService', () => ({
    fetchProjects: jest.fn(async () => []),
}));
jest.mock('../../../store/useStore', () => {
    const state = {
        tasksStore: { tasks: [], setTasks: jest.fn() },
        projectsStore: { setProjects: jest.fn() },
        tagsStore: { hasLoaded: true, isLoading: false },
    };
    return {
        useStore: Object.assign(
            (selector: (value: typeof state) => unknown) => selector(state),
            {
                getState: () => state,
            }
        ),
    };
});
jest.mock('../TaskList', () => () => null);
jest.mock('../TodayPlan', () => () => null);
jest.mock('../NextTaskSuggestion', () => () => null);
jest.mock('../WeeklyCompletionChart', () => () => null);
jest.mock('../TodaySettingsDropdown', () => () => null);
jest.mock('../../Productivity/ProductivityAssistant', () => () => null);

const originalFetch = global.fetch;
afterEach(() => {
    global.fetch = originalFetch;
    jest.useRealTimers();
});

test('Today renders the date in the profile language', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-18T12:00:00Z'));
    await i18n.init({
        lng: 'tr',
        fallbackLng: 'en',
        resources: { tr: { translation: tr }, en: { translation: en } },
        interpolation: { escapeValue: false },
    });
    global.fetch = jest.fn(async () => ({
        ok: true,
        json: async () => ({
            quotes: ['Türkçe alıntı'],
            today_settings: { showDailyQuote: false },
        }),
    })) as jest.Mock;
    render(
        <I18nextProvider i18n={i18n}>
            <TasksToday />
        </I18nextProvider>
    );
    expect(await screen.findByText('18 Aralık 2026')).toBeInTheDocument();
    expect(screen.queryByText('December 18th, 2026')).not.toBeInTheDocument();
});
