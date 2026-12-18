import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getApiPath } from '../../config/paths';
import type { useTerminalBridge } from './TerminalBridge';
import { sendKey } from './mobileTerminal';

type Tool = 'claude' | 'codex';
type Account = { email?: string | null; plan?: string | null };
type State = { available: boolean; platform: string } & Record<
    Tool,
    {
        installed: boolean;
        signedIn: boolean;
        active: Account | null;
        saved: (Account & { name: string; active: boolean })[];
    }
>;
const button =
    'rounded px-2 py-1 text-xs border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40';
const slug = (email: string) =>
    email
        .split('@')[0]
        .normalize('NFKD')
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .slice(0, 32) || 'account';

const TerminalAIAccounts: React.FC<{
    bridge: ReturnType<typeof useTerminalBridge>;
    children: React.ReactNode;
}> = ({ bridge, children }) => {
    const { t } = useTranslation();
    const tr = (key: string) => t(`terminal.accounts.${key}`);
    const [open, setOpen] = useState(false);
    const [data, setData] = useState<State | null>(null);
    const [error, setError] = useState(false);
    const [busy, setBusy] = useState(false);
    const [names, setNames] = useState<Record<Tool, string | undefined>>({
        claude: undefined,
        codex: undefined,
    });
    const [confirm, setConfirm] = useState('');
    const [restart, setRestart] = useState<Tool | null>(null);
    const timer = useRef<ReturnType<typeof setTimeout>>();
    useEffect(() => () => clearTimeout(timer.current), []);
    const refresh = async () => {
        setError(false);
        try {
            const response = await fetch(getApiPath('terminal/ai-accounts'), {
                credentials: 'include',
                cache: 'no-store',
            });
            if (!response.ok) throw new Error();
            setData(await response.json());
        } catch {
            setError(true);
        }
    };
    useEffect(() => {
        if (open) void refresh();
    }, [open]);
    const resumeCommand = (tool: Tool) => {
        const command =
            tool === 'claude' ? 'claude --continue' : 'codex resume --last';
        return data?.platform === 'win32'
            ? `${command}; if ($LASTEXITCODE -ne 0) { ${tool} }`
            : `${command} || ${tool}`;
    };
    const type = (command: string) => {
        const connection = bridge.connectionRef.current;
        if (!connection?.term.input) return;
        connection.term.input(command, true);
        sendKey(connection, 'enter');
    };
    const change = async (tool: Tool, action: string, name: string) => {
        setBusy(true);
        setError(false);
        try {
            const response = await fetch(
                getApiPath(`terminal/ai-accounts/${tool}/${action}`),
                {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name }),
                }
            );
            if (!response.ok) throw new Error();
            if (action === 'switch') setRestart(tool);
            setConfirm('');
            await refresh();
        } catch {
            setError(true);
        } finally {
            setBusy(false);
        }
    };
    const connected = !!bridge.connectionRef.current?.term.input;
    return (
        <div className="relative flex flex-1 min-h-0 flex-col">
            <div className="px-3 py-1 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 border-b border-gray-200 dark:border-gray-800">
                <button
                    className={button}
                    aria-expanded={open}
                    onClick={() => setOpen(!open)}
                >
                    {tr('title')}
                </button>
            </div>
            <div className="flex flex-1 min-h-0">
                <div className="flex flex-1 min-w-0 min-h-0">{children}</div>
                {open && (
                    <aside
                        aria-label={tr('title')}
                        className="absolute bottom-0 inset-x-0 z-20 max-h-[80%] overflow-y-auto rounded-t-xl border border-gray-200 bg-white p-4 text-gray-900 shadow-lg dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 sm:static sm:w-80 sm:shrink-0 sm:max-h-full sm:rounded-none"
                    >
                        <div className="flex justify-between gap-2 mb-3">
                            <h2 className="font-medium">{tr('title')}</h2>
                            <button
                                className={button}
                                onClick={() => setOpen(false)}
                            >
                                {tr('close')}
                            </button>
                        </div>
                        <button
                            className={button}
                            onClick={() => void refresh()}
                        >
                            {tr('refresh')}
                        </button>
                        {error && (
                            <p role="alert" className="text-sm text-red-600">
                                {tr('error')}
                            </p>
                        )}
                        {!data && !error && (
                            <p role="status">{tr('loading')}</p>
                        )}
                        {data && (
                            <>
                                {!data.available && (
                                    <p className="my-3 text-sm">
                                        {tr('unavailable')}
                                    </p>
                                )}
                                {(['claude', 'codex'] as Tool[]).map((tool) => {
                                    const item = data[tool];
                                    const install =
                                        tool === 'codex'
                                            ? 'npm install -g @openai/codex'
                                            : data.platform === 'win32'
                                              ? 'irm https://claude.ai/install.ps1 | iex'
                                              : 'curl -fsSL https://claude.ai/install.sh | bash';
                                    const name =
                                        names[tool] ||
                                        slug(item.active?.email || 'account');
                                    return (
                                        <section
                                            key={tool}
                                            className="my-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700 space-y-2"
                                        >
                                            <h3 className="font-medium">
                                                {tool === 'claude'
                                                    ? 'Claude Code'
                                                    : 'Codex'}
                                            </h3>
                                            <p className="text-sm">
                                                {tr(
                                                    item.installed
                                                        ? 'installed'
                                                        : 'missing'
                                                )}{' '}
                                                {data.available && (
                                                    <>
                                                        ·{' '}
                                                        {tr(
                                                            item.signedIn
                                                                ? 'signedIn'
                                                                : 'signedOut'
                                                        )}
                                                    </>
                                                )}
                                            </p>
                                            {item.active && (
                                                <p className="break-all text-sm">
                                                    {item.active.email}{' '}
                                                    {item.active.plan}
                                                </p>
                                            )}
                                            {!item.installed && (
                                                <>
                                                    <code className="block break-all text-xs">
                                                        {install}
                                                    </code>
                                                    <button
                                                        className={button}
                                                        disabled={!connected}
                                                        onClick={() =>
                                                            type(install)
                                                        }
                                                    >
                                                        {tr('type')}
                                                    </button>
                                                    {tool === 'claude' &&
                                                        data.platform ===
                                                            'win32' && (
                                                            <p className="text-xs">
                                                                {tr('git')}{' '}
                                                                <code>
                                                                    winget
                                                                    install --id
                                                                    Git.Git -e
                                                                </code>
                                                            </p>
                                                        )}
                                                </>
                                            )}
                                            <div className="flex flex-wrap gap-2">
                                                <button
                                                    className={button}
                                                    disabled={!connected}
                                                    onClick={() =>
                                                        type(
                                                            resumeCommand(tool)
                                                        )
                                                    }
                                                >
                                                    {tr(
                                                        tool === 'claude'
                                                            ? 'openClaude'
                                                            : 'openCodex'
                                                    )}
                                                </button>
                                                <button
                                                    className={button}
                                                    disabled={!connected}
                                                    onClick={() =>
                                                        type(
                                                            tool === 'claude'
                                                                ? '/login'
                                                                : 'codex login'
                                                        )
                                                    }
                                                >
                                                    {tr('login')}
                                                </button>
                                            </div>
                                            {tool === 'claude' && (
                                                <p className="text-xs text-gray-500">
                                                    {tr('claudeHint')}
                                                </p>
                                            )}
                                            {data.available && (
                                                <>
                                                    <label className="block text-sm">
                                                        {tr('name')}
                                                        <input
                                                            className="mt-1 w-full rounded border border-gray-300 bg-transparent p-1 dark:border-gray-600"
                                                            value={name}
                                                            maxLength={32}
                                                            onChange={(e) =>
                                                                setNames({
                                                                    ...names,
                                                                    [tool]: e
                                                                        .target
                                                                        .value,
                                                                })
                                                            }
                                                        />
                                                    </label>
                                                    <button
                                                        className={button}
                                                        disabled={
                                                            busy ||
                                                            !item.signedIn ||
                                                            !/^[a-z0-9-]{1,32}$/.test(
                                                                name
                                                            )
                                                        }
                                                        onClick={() =>
                                                            void change(
                                                                tool,
                                                                'save',
                                                                name
                                                            )
                                                        }
                                                    >
                                                        {tr('save')}
                                                    </button>
                                                    {item.saved.map(
                                                        (account) => (
                                                            <div
                                                                key={
                                                                    account.name
                                                                }
                                                                className="border-t border-gray-200 pt-2 text-sm dark:border-gray-700"
                                                            >
                                                                <p className="break-all">
                                                                    {
                                                                        account.name
                                                                    }{' '}
                                                                    {account.active &&
                                                                        `· ${tr('active')}`}
                                                                    <br />
                                                                    {
                                                                        account.email
                                                                    }{' '}
                                                                    {
                                                                        account.plan
                                                                    }
                                                                </p>
                                                                <div className="flex gap-2 mt-1">
                                                                    <button
                                                                        className={
                                                                            button
                                                                        }
                                                                        disabled={
                                                                            busy
                                                                        }
                                                                        onClick={() =>
                                                                            void change(
                                                                                tool,
                                                                                'switch',
                                                                                account.name
                                                                            )
                                                                        }
                                                                    >
                                                                        {tr(
                                                                            'switch'
                                                                        )}
                                                                    </button>
                                                                    <button
                                                                        className={
                                                                            button
                                                                        }
                                                                        disabled={
                                                                            busy
                                                                        }
                                                                        onClick={() =>
                                                                            setConfirm(
                                                                                `${tool}/${account.name}`
                                                                            )
                                                                        }
                                                                    >
                                                                        {tr(
                                                                            'remove'
                                                                        )}
                                                                    </button>
                                                                </div>
                                                                {confirm ===
                                                                    `${tool}/${account.name}` && (
                                                                    <div className="mt-2">
                                                                        <p>
                                                                            {tr(
                                                                                'confirm'
                                                                            )}
                                                                        </p>
                                                                        <button
                                                                            className={
                                                                                button
                                                                            }
                                                                            disabled={
                                                                                busy
                                                                            }
                                                                            onClick={() =>
                                                                                void change(
                                                                                    tool,
                                                                                    'remove',
                                                                                    account.name
                                                                                )
                                                                            }
                                                                        >
                                                                            {tr(
                                                                                'remove'
                                                                            )}
                                                                        </button>
                                                                        <button
                                                                            className={
                                                                                button
                                                                            }
                                                                            onClick={() =>
                                                                                setConfirm(
                                                                                    ''
                                                                                )
                                                                            }
                                                                        >
                                                                            {tr(
                                                                                'cancel'
                                                                            )}
                                                                        </button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )
                                                    )}
                                                </>
                                            )}
                                            {restart === tool && (
                                                <div
                                                    role="status"
                                                    className="rounded bg-blue-50 p-2 text-sm dark:bg-blue-950"
                                                >
                                                    <p>
                                                        {tr(
                                                            tool === 'claude'
                                                                ? 'restartClaude'
                                                                : 'restartCodex'
                                                        )}
                                                    </p>
                                                    <button
                                                        className={button}
                                                        disabled={
                                                            !connected || busy
                                                        }
                                                        onClick={() => {
                                                            type('/exit');
                                                            setBusy(true);
                                                            timer.current =
                                                                setTimeout(
                                                                    () => {
                                                                        type(
                                                                            resumeCommand(
                                                                                tool
                                                                            )
                                                                        );
                                                                        setBusy(
                                                                            false
                                                                        );
                                                                        setRestart(
                                                                            null
                                                                        );
                                                                    },
                                                                    1500
                                                                );
                                                        }}
                                                    >
                                                        {tr('restart')}
                                                    </button>
                                                </div>
                                            )}
                                        </section>
                                    );
                                })}
                            </>
                        )}
                    </aside>
                )}
            </div>
        </div>
    );
};
export default TerminalAIAccounts;
