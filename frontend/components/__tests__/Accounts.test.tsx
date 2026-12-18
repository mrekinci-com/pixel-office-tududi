import React from 'react';
import {
    render,
    screen,
    fireEvent,
    waitFor,
    cleanup,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Accounts from '../Accounts';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (_key: string, fallback: string) => fallback }),
}));
const originalFetch = global.fetch;
const originalLocation = window.location;
const assign = jest.fn();
const users = [
    { id: 1, email: 'first@test.com', active: true },
    { id: 2, email: 'second@test.com', name: 'Second', active: false },
];
beforeEach(() => {
    Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/profile', assign },
    });
    global.fetch = jest.fn(async () => ({
        ok: true,
        json: async () => users,
    })) as any;
    assign.mockClear();
});
afterEach(() => {
    cleanup();
    global.fetch = originalFetch;
    Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
    });
});
const mount = (isAdmin = false) =>
    render(
        <MemoryRouter>
            <Accounts isAdmin={isAdmin} />
        </MemoryRouter>
    );
test('lists active account and switches with a full reload', async () => {
    mount();
    fireEvent.click(
        await screen.findByRole('button', { name: 'Switch account: Second' })
    );
    await waitFor(() =>
        expect(assign).toHaveBeenCalledWith('http://localhost/profile')
    );
    expect(global.fetch).toHaveBeenCalledWith(
        '/api/accounts/switch',
        expect.objectContaining({ body: '{"user_id":2}', method: 'POST' })
    );
    expect(screen.getByText(/Active account/)).toBeTruthy();
});
test('add modal submits credentials and shows errors', async () => {
    mount();
    await screen.findByText('Second');
    fireEvent.click(screen.getByRole('button', { name: 'Add account' }));
    expect(screen.getByLabelText('Email').getAttribute('autocomplete')).toBe(
        'username'
    );
    expect(screen.getByLabelText('Password').getAttribute('autocomplete')).toBe(
        'current-password'
    );
    fireEvent.change(screen.getByLabelText('Email'), {
        target: { value: 'new@test.com' },
    });
    fireEvent.change(screen.getByLabelText('Password'), {
        target: { value: 'secret' },
    });
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false });
    fireEvent.submit(screen.getByLabelText('Email').closest('form')!);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(global.fetch).toHaveBeenCalledWith(
        '/api/accounts/add',
        expect.objectContaining({
            body: '{"email":"new@test.com","password":"secret"}',
        })
    );
    expect(assign).not.toHaveBeenCalled();
});
test.each([true, false])(
    'account panel admin link visibility: %s',
    async (admin) => {
        mount(admin);
        await screen.findByText('Second');
        expect(
            !!screen.queryByRole('link', {
                name: 'Create account / Manage users',
            })
        ).toBe(admin);
    }
);
test('removes a non-active account then reloads', async () => {
    mount();
    fireEvent.click(
        await screen.findByRole('button', {
            name: 'Remove from this browser: second@test.com',
        })
    );
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(global.fetch).toHaveBeenCalledWith(
        '/api/accounts/remove',
        expect.objectContaining({ body: '{"user_id":2}' })
    );
});

test('uses avatar images and falls back to initials when the file is missing', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
        ok: true,
        json: async () => [
            {
                id: 1,
                email: 'first@test.com',
                name: 'First User',
                avatar_image: '/avatars/missing.png',
                active: true,
            },
        ],
    });
    mount();
    await screen.findByText('First User');
    const image = document.querySelector('img')!;
    expect(image).toHaveAttribute('src', '/api/avatars/missing.png');
    fireEvent.error(image);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText('FU')).toBeInTheDocument();
});
