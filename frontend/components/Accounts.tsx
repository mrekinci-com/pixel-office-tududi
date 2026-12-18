import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
    CheckCircleIcon,
    UserPlusIcon,
    UsersIcon,
    XMarkIcon,
} from '@heroicons/react/24/outline';
import appI18n from 'i18next';
import { getApiPath } from '../config/paths';

interface Account {
    id: number;
    email: string;
    name: string | null;
    app_title: string | null;
    avatar_image?: string | null;
    active: boolean;
}

// Same colour for the same account everywhere (menu, profile tab).
const AVATAR_COLOURS = [
    'bg-blue-600',
    'bg-emerald-600',
    'bg-violet-600',
    'bg-amber-600',
    'bg-rose-600',
    'bg-cyan-600',
    'bg-indigo-600',
    'bg-teal-600',
];

function initials(account: Account) {
    const source = (account.name || account.email || '?').trim();
    const words = source.split(/[\s@._-]+/).filter(Boolean);
    const letters =
        words.length > 1 && account.name
            ? words[0][0] + words[1][0]
            : source[0];
    return letters.toLocaleUpperCase(appI18n.language || 'en');
}

function Avatar({ account, size }: { account: Account; size: 'sm' | 'md' }) {
    const box = size === 'md' ? 'h-10 w-10 text-sm' : 'h-8 w-8 text-xs';
    // A missing picture file falls back to the initials, never a broken image.
    const [failed, setFailed] = useState(false);
    if (account.avatar_image && !failed) {
        return (
            <img
                src={getApiPath(account.avatar_image)}
                alt=""
                onError={() => setFailed(true)}
                className={`${box} shrink-0 rounded-full object-cover`}
            />
        );
    }
    const colour = AVATAR_COLOURS[account.id % AVATAR_COLOURS.length];
    return (
        <span
            aria-hidden="true"
            className={`${box} ${colour} shrink-0 rounded-full text-white font-semibold flex items-center justify-center select-none`}
        >
            {initials(account)}
        </span>
    );
}

interface Props {
    isAdmin?: boolean;
    // 'menu': compact list in the avatar dropdown; 'page': the Profile > Hesaplar card.
    variant?: 'menu' | 'page';
}

export default function Accounts({ isAdmin = false, variant = 'page' }: Props) {
    const { t } = useTranslation();
    const [accounts, setAccounts] = useState<Account[]>([]);
    const [open, setOpen] = useState(false);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        let cancelled = false;
        fetch(getApiPath('accounts'), { credentials: 'include' })
            .then(async (response) => {
                if (!response.ok) throw new Error();
                const data = await response.json();
                if (!cancelled && Array.isArray(data)) setAccounts(data);
            })
            .catch(() => {
                if (!cancelled)
                    setError(
                        t('accounts.loadError', 'Unable to load accounts')
                    );
            });
        return () => {
            cancelled = true;
        };
    }, [t]);

    const change = async (action: string, body: object) => {
        if (busy) return;
        setBusy(true);
        setError('');
        try {
            const response = await fetch(getApiPath(`accounts/${action}`), {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
            if (!response.ok) throw new Error();
            setPassword('');
            window.location.assign(window.location.href);
        } catch {
            setError(
                t(
                    action === 'add'
                        ? 'accounts.credentialsError'
                        : 'accounts.changeError',
                    action === 'add'
                        ? 'Unable to add account. Check your credentials and email verification.'
                        : 'Unable to change account'
                )
            );
            setBusy(false);
        }
    };

    const closeDialog = () => {
        if (busy) return;
        setOpen(false);
        setPassword('');
        setError('');
    };
    const page = variant === 'page';
    const active = accounts.find((account) => account.active);
    const others = accounts.filter((account) => !account.active);
    const label = (account: Account) => account.name || account.email;

    return (
        <section
            aria-label={t('accounts.title', 'Accounts')}
            className={
                page
                    ? 'max-w-xl rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-5 text-gray-900 dark:text-gray-100'
                    : 'w-72 px-2 pt-2 pb-1 text-gray-900 dark:text-gray-100'
            }
        >
            {page && (
                <header className="mb-4">
                    <h3 className="text-base font-semibold">
                        {t('accounts.title', 'Accounts')}
                    </h3>
                    <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                        {t(
                            'accounts.pageHint',
                            'Switch with one click between the accounts added in this browser.'
                        )}
                    </p>
                </header>
            )}

            {active && (
                <div className="flex items-center gap-3 rounded-lg bg-gray-50 dark:bg-gray-900/40 px-3 py-2.5">
                    <Avatar account={active} size="md" />
                    <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">
                            {label(active)}
                        </div>
                        {active.name && (
                            <div className="truncate text-xs text-gray-500 dark:text-gray-400">
                                {active.email}
                            </div>
                        )}
                        <div className="mt-0.5 flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                            <CheckCircleIcon className="h-3.5 w-3.5" />
                            {t('accounts.active', 'Active account')}
                        </div>
                    </div>
                </div>
            )}

            {others.length > 0 && (
                <div className="mt-3">
                    <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                        {t('accounts.otherAccounts', 'Other accounts')}
                    </div>
                    <ul className="space-y-0.5">
                        {others.map((account) => (
                            <li key={account.id} className="group relative">
                                <button
                                    type="button"
                                    disabled={busy}
                                    aria-label={`${t('accounts.switch', 'Switch account')}: ${label(account)}`}
                                    onClick={() =>
                                        change('switch', {
                                            user_id: account.id,
                                        })
                                    }
                                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2 pr-10 text-left transition-colors hover:bg-gray-100 dark:hover:bg-gray-700/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60"
                                >
                                    <Avatar account={account} size="sm" />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-medium">
                                            {label(account)}
                                        </span>
                                        {account.name && (
                                            <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                                                {account.email}
                                            </span>
                                        )}
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    disabled={busy}
                                    title={t(
                                        'accounts.remove',
                                        'Remove from this browser'
                                    )}
                                    aria-label={`${t('accounts.remove', 'Remove from this browser')}: ${account.email}`}
                                    onClick={() =>
                                        change('remove', {
                                            user_id: account.id,
                                        })
                                    }
                                    className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-gray-400 transition hover:bg-gray-200 hover:text-gray-700 dark:hover:bg-gray-600 dark:hover:text-gray-100 focus:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                                        page
                                            ? ''
                                            : 'opacity-0 group-hover:opacity-100'
                                    }`}
                                >
                                    <XMarkIcon className="h-4 w-4" />
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            <div className={page ? 'mt-4 flex flex-wrap gap-2' : 'mt-1'}>
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                        setError('');
                        setOpen(true);
                    }}
                    className={
                        page
                            ? 'inline-flex items-center gap-2 rounded-lg border border-gray-300 dark:border-gray-600 px-4 py-2 text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-60'
                            : 'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700/60 disabled:opacity-60'
                    }
                >
                    <span
                        aria-hidden="true"
                        className={`flex shrink-0 items-center justify-center rounded-full ${
                            page
                                ? ''
                                : 'h-8 w-8 border border-dashed border-gray-300 dark:border-gray-600'
                        }`}
                    >
                        <UserPlusIcon className="h-4 w-4" />
                    </span>
                    {t('accounts.add', 'Add account')}
                </button>
                {page && isAdmin && (
                    <Link
                        to="/admin/users"
                        className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                    >
                        <UsersIcon className="h-4 w-4" />
                        {t('accounts.manage', 'Create account / Manage users')}
                    </Link>
                )}
            </div>
            {error && !open && (
                <p
                    role="alert"
                    className="mt-2 px-3 text-xs text-red-600 dark:text-red-400"
                >
                    {error}
                </p>
            )}

            {open &&
                createPortal(
                    <div
                        className="fixed inset-0 z-[100] flex items-center justify-center bg-gray-900/60 p-4"
                        onMouseDown={(event) => {
                            event.stopPropagation();
                            if (event.target === event.currentTarget)
                                closeDialog();
                        }}
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="add-account-title"
                            className="w-full max-w-sm rounded-2xl bg-white dark:bg-gray-800 p-6 text-gray-900 dark:text-white shadow-2xl"
                            onKeyDown={(event) => {
                                if (event.key === 'Escape') closeDialog();
                            }}
                        >
                            <div className="flex items-center gap-3">
                                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300">
                                    <UserPlusIcon className="h-5 w-5" />
                                </span>
                                <div>
                                    <h2
                                        id="add-account-title"
                                        className="text-base font-semibold"
                                    >
                                        {t('accounts.add', 'Add account')}
                                    </h2>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">
                                        {t(
                                            'accounts.addHint',
                                            'Enter the password once; afterwards you switch with one click.'
                                        )}
                                    </p>
                                </div>
                            </div>
                            <form
                                className="mt-5 space-y-4"
                                onSubmit={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    change('add', { email, password });
                                }}
                            >
                                <label className="block text-sm font-medium">
                                    {t('accounts.email', 'Email')}
                                    <input
                                        autoFocus
                                        required
                                        type="email"
                                        autoComplete="username"
                                        value={email}
                                        onChange={(event) =>
                                            setEmail(event.target.value)
                                        }
                                        className="mt-1 block w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                                    />
                                </label>
                                <label className="block text-sm font-medium">
                                    {t('accounts.password', 'Password')}
                                    <input
                                        required
                                        type="password"
                                        autoComplete="current-password"
                                        value={password}
                                        onChange={(event) =>
                                            setPassword(event.target.value)
                                        }
                                        className="mt-1 block w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                                    />
                                </label>
                                {error && (
                                    <p
                                        role="alert"
                                        className="rounded-lg bg-red-50 dark:bg-red-900/30 px-3 py-2 text-xs text-red-700 dark:text-red-300"
                                    >
                                        {error}
                                    </p>
                                )}
                                <div className="flex justify-end gap-2 pt-1">
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={closeDialog}
                                        className="rounded-lg px-4 py-2 text-sm font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-60"
                                    >
                                        {t('accounts.cancel', 'Cancel')}
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={busy}
                                        className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                                    >
                                        {busy
                                            ? t('accounts.adding', 'Adding…')
                                            : t('accounts.add', 'Add account')}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>,
                    document.body
                )}
        </section>
    );
}
