import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ProfileSettings from '../Profile/ProfileSettings';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (_key: string, fallback: string) => fallback || _key,
        i18n: { language: 'en', on: jest.fn(), off: jest.fn() },
    }),
}));
jest.mock('../Shared/ToastContext', () => ({
    useToast: () => ({
        showSuccessToast: jest.fn(),
        showErrorToast: jest.fn(),
    }),
}));
jest.mock('../../utils/timezoneUtils', () => ({
    getTimezonesByRegion: () => ({}),
    getRegionDisplayName: () => '',
}));
const originalFetch = global.fetch;
beforeEach(() => {
    global.fetch = jest.fn(async (url: any) => ({
        ok: true,
        json: async () =>
            String(url).endsWith('/accounts')
                ? []
                : { email: 'owner@test.com' },
    })) as any;
});
afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
});
test.each([true, false])(
    'profile accounts tab only shows user management for admin=%s',
    async (admin) => {
        render(
            <MemoryRouter>
                <ProfileSettings
                    currentUser={{
                        uid: 'owner',
                        email: 'owner@test.com',
                        is_admin: admin,
                    }}
                />
            </MemoryRouter>
        );
        fireEvent.click(
            await screen.findByRole('button', { name: 'Accounts' })
        );
        expect(
            screen.queryByRole('button', { name: 'Save Changes' })
        ).toBeNull();
        expect(
            screen.getByRole('button', { name: 'Add account' })
        ).toBeTruthy();
        expect(
            !!screen.queryByRole('link', {
                name: 'Create account / Manage users',
            })
        ).toBe(admin);
    }
);
