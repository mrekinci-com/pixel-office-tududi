import { localizeApiMessage } from '../utils/localizeApiMessage';
import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import i18n from 'i18next';
import { useTranslation } from 'react-i18next';
import { getApiPath, getAssetPath } from '../config/paths';

// Remember the email locally; the browser password manager handles passwords.
const REMEMBERED_EMAIL_KEY = 'tududi_login_email';

function readRememberedEmail(): string {
    try {
        return localStorage.getItem(REMEMBERED_EMAIL_KEY) || '';
    } catch {
        return '';
    }
}

function storeRememberedEmail(email: string, remember: boolean): void {
    try {
        if (remember) localStorage.setItem(REMEMBERED_EMAIL_KEY, email);
        else localStorage.removeItem(REMEMBERED_EMAIL_KEY);
    } catch {
        // private window or blocked storage: the login itself still works
    }
}

const Login: React.FC = () => {
    const [email, setEmail] = useState(readRememberedEmail);
    const [password, setPassword] = useState('');
    // Remembered logins are enabled by default; unchecked uses a browser-session cookie.
    const [remember, setRemember] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [successMessage, setSuccessMessage] = useState<string | null>(null);
    const [registrationEnabled, setRegistrationEnabled] = useState(false);
    const navigate = useNavigate();
    const { t } = useTranslation();
    const [searchParams] = useSearchParams();
    const [isDarkMode] = useState<boolean>(() => {
        const storedPreference = localStorage.getItem('isDarkMode');
        return storedPreference !== null
            ? storedPreference === 'true'
            : window.matchMedia('(prefers-color-scheme: dark)').matches;
    });

    useEffect(() => {
        document.documentElement.classList.toggle('dark', isDarkMode);
    }, [isDarkMode]);

    // Check for verification status in URL params
    useEffect(() => {
        const verified = searchParams.get('verified');
        const verifyError = searchParams.get('error');

        if (verified === 'true') {
            setSuccessMessage(
                t(
                    'auth.email_verified',
                    'Your email has been verified! You can now log in.'
                )
            );
        } else if (verified === 'false') {
            if (verifyError === 'expired') {
                setError(
                    t(
                        'auth.verification_expired',
                        'Verification link has expired. Please register again.'
                    )
                );
            } else if (verifyError === 'already_verified') {
                setSuccessMessage(
                    t(
                        'auth.already_verified',
                        'Your email is already verified. You can log in.'
                    )
                );
            } else {
                setError(
                    t(
                        'auth.verification_failed',
                        'Email verification failed. Please try again.'
                    )
                );
            }
        }
    }, [searchParams, t]);

    // Check if registration is enabled
    useEffect(() => {
        const checkRegistration = async () => {
            try {
                const response = await fetch(
                    getApiPath('registration-status'),
                    {
                        credentials: 'include',
                    }
                );
                if (response.ok) {
                    const data = await response.json();
                    setRegistrationEnabled(data.enabled);
                }
            } catch (err) {
                console.error('Error checking registration status:', err);
            }
        };
        checkRegistration();
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        try {
            const response = await fetch(getApiPath('login'), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ email, password, remember }),
                credentials: 'include',
            });

            const data = await response.json();

            if (response.ok) {
                storeRememberedEmail(email, remember);
                if (data.user && data.user.language) {
                    await i18n.changeLanguage(data.user.language);
                }

                window.dispatchEvent(
                    new CustomEvent('userLoggedIn', { detail: data.user })
                );

                navigate('/today');
            } else {
                if (data.email_not_verified) {
                    setError(
                        t(
                            'auth.email_not_verified',
                            'Please verify your email address before logging in.'
                        )
                    );
                } else {
                    setError(
                        localizeApiMessage(
                            data.error || data.errors?.[0],
                            t(
                                'ui.loginFailedPleaseTryAgain',
                                'Login failed. Please try again.'
                            )
                        )
                    );
                }
            }
        } catch (err) {
            setError(
                t(
                    'ui.anErrorOccurredPleaseTryAgain',
                    'An error occurred. Please try again.'
                )
            );
            console.error('Error during login:', err);
        }
    };

    return (
        <>
            {/* Navbar */}
            <nav className="fixed top-0 left-0 right-0 z-50 text-gray-900 dark:text-white">
                <div className="h-16 flex items-center px-4 sm:px-6 lg:px-8">
                    <span
                        className={`text-2xl font-bold tracking-tight ${isDarkMode ? 'text-gray-100' : 'text-gray-900'}`}
                    >
                        Tududi
                    </span>
                </div>
            </nav>

            {/* Main Content */}
            <div className="bg-gray-100 dark:bg-gray-900 min-h-screen px-4 pt-16 flex items-center justify-center">
                <div className="w-full max-w-7xl flex flex-col lg:flex-row items-center justify-center gap-12 lg:gap-16">
                    {/* Left side - Login Form */}
                    <div className="w-full lg:w-auto flex flex-col items-center">
                        <div className="p-10 rounded-lg w-full max-w-2xl">
                            <h2 className="text-center text-2xl font-semibold text-gray-700 dark:text-gray-200 mb-12">
                                {t('auth.login', 'Login')}
                            </h2>
                            {successMessage && (
                                <div className="mb-4 text-center text-green-600 dark:text-green-400">
                                    {successMessage}
                                </div>
                            )}
                            {error && (
                                <div className="mb-4 text-center text-red-500">
                                    {error}
                                </div>
                            )}
                            <form onSubmit={handleSubmit}>
                                <div className="mb-4">
                                    <label
                                        htmlFor="email"
                                        className="block text-gray-600 dark:text-gray-300 mb-1"
                                    >
                                        {t('auth.email', 'Email')}
                                    </label>
                                    <input
                                        type="email"
                                        id="email"
                                        name="email"
                                        // lets the phone's password manager offer and save the login
                                        autoComplete="username"
                                        autoCapitalize="none"
                                        value={email}
                                        onChange={(e) =>
                                            setEmail(e.target.value)
                                        }
                                        className="w-full px-4 py-2 border dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                                        data-testid="login-email"
                                        required
                                    />
                                </div>
                                <div className="mb-4">
                                    <label
                                        htmlFor="password"
                                        className="block text-gray-600 dark:text-gray-300 mb-1"
                                    >
                                        {t('auth.password', 'Password')}
                                    </label>
                                    <input
                                        type="password"
                                        id="password"
                                        name="password"
                                        autoComplete="current-password"
                                        value={password}
                                        onChange={(e) =>
                                            setPassword(e.target.value)
                                        }
                                        className="w-full px-4 py-2 border dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100"
                                        data-testid="login-password"
                                        required
                                    />
                                </div>
                                <label className="mb-4 flex items-center gap-2 text-gray-600 dark:text-gray-300 select-none">
                                    <input
                                        type="checkbox"
                                        checked={remember}
                                        onChange={(e) =>
                                            setRemember(e.target.checked)
                                        }
                                        className="h-4 w-4 rounded border-gray-300 dark:border-gray-600 text-blue-600 focus:ring-blue-500"
                                        data-testid="login-remember"
                                    />
                                    {t('auth.rememberMe', 'Remember me')}
                                </label>
                                <button
                                    type="submit"
                                    className="w-full bg-blue-500 text-white py-2 rounded-lg hover:bg-blue-600 transition-colors"
                                    data-testid="login-submit"
                                >
                                    {t('auth.login', 'Login')}
                                </button>
                            </form>
                            {registrationEnabled && (
                                <div className="mt-6 text-center text-gray-600 dark:text-gray-400">
                                    {t(
                                        'auth.no_account',
                                        "Don't have an account?"
                                    )}{' '}
                                    <Link
                                        to="/register"
                                        className="text-blue-500 hover:text-blue-600"
                                    >
                                        {t('auth.sign_up', 'Sign Up')}
                                    </Link>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Right side - Graphic */}
                    <div className="hidden lg:flex items-center justify-center">
                        <img
                            src={getAssetPath('login-gfx.png')}
                            alt={t(
                                'ui.loginIllustration',
                                'Login illustration'
                            )}
                            className="max-w-md w-full h-auto"
                        />
                    </div>
                </div>
            </div>
        </>
    );
};

export default Login;
