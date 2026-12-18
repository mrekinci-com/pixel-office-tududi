import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TerminalAIAccounts from '../TerminalAIAccounts';
import type { useTerminalBridge } from '../TerminalBridge';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));
const state = {
    available: true,
    platform: 'linux',
    claude: {
        installed: true,
        signedIn: true,
        active: { email: 'person@example.com', plan: 'pro' },
        saved: [{ name: 'person', email: 'person@example.com', active: true }],
    },
    codex: { installed: false, signedIn: false, active: null, saved: [] },
};
describe('Terminal AI accounts', () => {
    const input = jest.fn();
    const bridge = {
        connectionRef: { current: { term: { input } } },
    } as unknown as ReturnType<typeof useTerminalBridge>;
    beforeEach(() => {
        input.mockClear();
        global.fetch = jest
            .fn()
            .mockResolvedValue({ ok: true, json: async () => state });
    });
    afterEach(() => jest.restoreAllMocks());
    it('writes raw commands and Enter separately and confirms removal inside the panel', async () => {
        render(
            <TerminalAIAccounts bridge={bridge}>
                <div>terminal</div>
            </TerminalAIAccounts>
        );
        fireEvent.click(screen.getByText('terminal.accounts.title'));
        await screen.findByText('Claude Code');
        fireEvent.click(screen.getByText('terminal.accounts.openClaude'));
        expect(input.mock.calls).toEqual([
            ['claude --continue || claude', true],
            ['\r', true],
        ]);
        fireEvent.click(screen.getByText('terminal.accounts.remove'));
        expect(
            screen.getByText('terminal.accounts.confirm')
        ).toBeInTheDocument();
        expect(fetch).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getAllByText('terminal.accounts.remove')[1]);
        await waitFor(() =>
            expect(fetch).toHaveBeenCalledWith(
                expect.stringContaining('/claude/remove'),
                expect.objectContaining({
                    method: 'POST',
                    body: JSON.stringify({ name: 'person' }),
                })
            )
        );
    });
    it.each(['linux', 'win32'])(
        'uses the host platform %s for conversation fallbacks',
        async (platform) => {
            (fetch as jest.Mock).mockResolvedValue({
                ok: true,
                json: async () => ({ ...state, platform }),
            });
            render(
                <TerminalAIAccounts bridge={bridge}>
                    <div>terminal</div>
                </TerminalAIAccounts>
            );
            fireEvent.click(screen.getByText('terminal.accounts.title'));
            await screen.findByText('Claude Code');
            fireEvent.click(screen.getByText('terminal.accounts.openClaude'));
            fireEvent.click(screen.getByText('terminal.accounts.openCodex'));
            expect(input.mock.calls).toEqual([
                [
                    platform === 'win32'
                        ? 'claude --continue; if ($LASTEXITCODE -ne 0) { claude }'
                        : 'claude --continue || claude',
                    true,
                ],
                ['\r', true],
                [
                    platform === 'win32'
                        ? 'codex resume --last; if ($LASTEXITCODE -ne 0) { codex }'
                        : 'codex resume --last || codex',
                    true,
                ],
                ['\r', true],
            ]);
        }
    );
    it('offers commands but hides saving when host access is unavailable', async () => {
        (fetch as jest.Mock).mockResolvedValue({
            ok: true,
            json: async () => ({ ...state, available: false }),
        });
        render(
            <TerminalAIAccounts bridge={bridge}>
                <div>terminal</div>
            </TerminalAIAccounts>
        );
        fireEvent.click(screen.getByText('terminal.accounts.title'));
        await screen.findByText('terminal.accounts.unavailable');
        expect(
            screen.queryByText('terminal.accounts.save')
        ).not.toBeInTheDocument();
        fireEvent.click(screen.getByText('terminal.accounts.type'));
        expect(input.mock.calls).toEqual([
            ['npm install -g @openai/codex', true],
            ['\r', true],
        ]);
    });
});
