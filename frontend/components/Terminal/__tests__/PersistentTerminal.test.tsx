import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import PersistentTerminal from '../PersistentTerminal';
import { useTerminalBridge } from '../TerminalBridge';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (_key: string, fallback: string) => fallback }),
}));
jest.mock('../TerminalConfig', () => ({
    useTerminalConfig: () => ({
        config: {
            url: '/terminal-frame',
            uploadEnabled: true,
            label: 'Terminal',
        },
        loading: false,
    }),
}));
jest.mock('../TerminalBridge', () => ({ useTerminalBridge: jest.fn() }));
jest.mock('../TerminalAIAccounts', () => ({
    __esModule: true,
    default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock('../TerminalUploadControl', () => () => null);

test.each([false, true])(
    'preserves the iframe and bridge, refits on return (phone=%s)',
    async (phone) => {
        window.matchMedia = jest
            .fn()
            .mockImplementation(() => ({
                matches: phone,
                addEventListener: jest.fn(),
                removeEventListener: jest.fn(),
            }));
        const focus = jest.fn();
        const load = jest.fn();
        const connect = jest.fn();
        (useTerminalBridge as jest.Mock).mockImplementation(() => {
            const bridge = React.useRef<any>();
            if (!bridge.current) {
                connect();
                bridge.current = {
                    iframeRef: React.createRef(),
                    dropZoneRef: React.createRef(),
                    connectionRef: { current: { term: { focus } } },
                    connectionVersion: 1,
                    onLoad: load,
                };
            }
            return bridge.current;
        });
        render(
            <MemoryRouter initialEntries={['/today']}>
                <Link to="/terminal">Terminal route</Link>
                <Link to="/today">Today route</Link>
                <PersistentTerminal />
            </MemoryRouter>
        );
        expect(screen.queryByTitle('Terminal')).toBeNull();
        fireEvent.click(screen.getByText('Terminal route'));
        const iframe = screen.getByTitle('Terminal') as HTMLIFrameElement;
        fireEvent.load(iframe);
        const resize = jest.fn();
        iframe.contentWindow!.addEventListener('resize', resize);
        await waitFor(() => expect(focus).toHaveBeenCalled());
        focus.mockClear();
        resize.mockClear();
        if (phone) {
            expect(document.body.style.overflow).toBe('hidden');
            fireEvent.click(
                screen.getByRole('button', { name: 'Screen text' })
            );
            expect(screen.getByRole('dialog')).toBeInTheDocument();
        }
        fireEvent.click(screen.getByText('Today route'));
        if (phone) {
            expect(document.body.style.overflow).not.toBe('hidden');
            expect(screen.queryByRole('dialog')).toBeNull();
            expect(screen.queryByRole('toolbar')).toBeNull();
        }
        expect(screen.getByTitle('Terminal')).toBe(iframe);
        expect(iframe.closest('[aria-hidden]')).toHaveAttribute(
            'aria-hidden',
            'true'
        );
        fireEvent.click(screen.getByText('Terminal route'));
        expect(screen.getByTitle('Terminal')).toBe(iframe);
        expect(iframe).toHaveAttribute('src', '/terminal-frame');
        await waitFor(() => expect(resize).toHaveBeenCalledTimes(1));
        expect(focus).toHaveBeenCalledTimes(1);
        expect(connect).toHaveBeenCalledTimes(1);
        expect(load).toHaveBeenCalledTimes(1);
    }
);
