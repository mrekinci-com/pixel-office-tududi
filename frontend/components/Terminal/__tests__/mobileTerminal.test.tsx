import React from 'react';
import {
    act,
    fireEvent,
    render,
    screen,
    waitFor,
} from '@testing-library/react';
import {
    bindTouchScroll,
    nextFontSize,
    pressKey,
    reconnect,
    waitingForReconnect,
    screenText,
    scrollLines,
    scrollPage,
    sendKey,
} from '../mobileTerminal';
import type { TerminalConnection } from '../TerminalBridge';
import TerminalPage from '../TerminalPage';
import { TerminalProvider } from '../TerminalConfig';

jest.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (_key: string, fallback: string) => fallback }),
}));

function makeConnection(mouseMode = 'any') {
    const element = document.createElement('div');
    Object.defineProperty(element, 'clientHeight', { value: 320 });
    document.body.appendChild(element);
    const lines = ['first line   ', '', 'third', '─'.repeat(50), '', ''];
    const term = {
        attachCustomKeyEventHandler: jest.fn(),
        hasSelection: jest.fn(() => false),
        clearSelection: jest.fn(),
        paste: jest.fn(),
        focus: jest.fn(),
        input: jest.fn(),
        scrollPages: jest.fn(),
        options: { fontSize: 14 },
        rows: 20,
        cols: 50,
        element,
        textarea: document.createElement('textarea'),
        modes: { mouseTrackingMode: mouseMode },
        buffer: {
            active: {
                viewportY: 0,
                length: lines.length,
                getLine: (y: number) =>
                    y < lines.length
                        ? {
                              translateToString: (trim?: boolean) =>
                                  trim ? lines[y].trimEnd() : lines[y],
                          }
                        : undefined,
            },
        },
    };
    const connection = {
        term,
        document,
        window,
    } as unknown as TerminalConnection;
    return { connection, term, element };
}

describe('phone terminal helpers', () => {
    it('sends real key bytes through the input API', () => {
        const { connection, term } = makeConnection();
        expect(sendKey(connection, 'escape')).toBe(true);
        sendKey(connection, 'shiftTab');
        sendKey(connection, 'up');
        sendKey(connection, 'ctrlC');
        expect(term.input.mock.calls).toEqual([
            ['\x1b', true],
            ['\x1b[Z', true],
            ['\x1b[A', true],
            ['\x03', true],
        ]);
        expect(term.paste).not.toHaveBeenCalled();
        expect(sendKey(null, 'enter')).toBe(false);
    });

    it('turns pages with PgUp/PgDn for Claude Code, and scrolls history in a plain shell', () => {
        const claude = makeConnection('any');
        scrollPage(claude.connection, -1);
        scrollPage(claude.connection, 1);
        expect(claude.term.input.mock.calls).toEqual([
            ['\x1b[5~', true],
            ['\x1b[6~', true],
        ]);
        const shell = makeConnection('none');
        scrollPage(shell.connection, -1);
        expect(shell.term.scrollPages).toHaveBeenCalledWith(-1);
        expect(shell.term.input).not.toHaveBeenCalled();
    });

    it('sends one wheel step per line, older text = wheel up', () => {
        const { connection, element } = makeConnection();
        const steps: number[] = [];
        element.addEventListener('wheel', (event) =>
            steps.push((event as WheelEvent).deltaY)
        );
        scrollLines(connection, -3);
        scrollLines(connection, 1);
        expect(steps).toEqual([-16, -16, -16, 16]); // 320 px / 20 rows
    });

    it('turns a swipe into wheel steps line by line, only while the program tracks the mouse', () => {
        for (const [mode, expected] of [
            ['any', [-16, -16, -16, 16]],
            ['none', []],
        ] as const) {
            const { connection, element } = makeConnection(mode);
            const steps: number[] = [];
            element.addEventListener('wheel', (event) =>
                steps.push((event as WheelEvent).deltaY)
            );
            let now = 0;
            const frames = {
                request: jest.fn(() => 1),
                cancel: jest.fn(),
                now: () => now,
            };
            const dispose = bindTouchScroll(connection, frames);
            const touch = (type: string, y?: number) =>
                element.dispatchEvent(
                    Object.assign(new Event(type, { cancelable: true }), {
                        touches: y === undefined ? [] : [{ clientY: y }],
                    })
                );
            touch('touchstart', 100);
            now = 500;
            touch('touchmove', 150); // finger down 50 px = 3 lines of 16 px (2 px carried) → older text
            now = 1000;
            touch('touchmove', 130); // back up 20 px (with the 2 carried: −18) = 1 line newer
            touch('touchend');
            expect(steps).toEqual(expected);
            expect(frames.request).not.toHaveBeenCalled(); // slow drag: no glide
            dispose();
            touch('touchstart', 100);
            touch('touchmove', 400);
            expect(steps).toEqual(expected);
        }
    });

    it('keeps gliding after a quick flick and slows down', () => {
        const { connection, element } = makeConnection('any');
        const steps: number[] = [];
        element.addEventListener('wheel', (event) =>
            steps.push((event as WheelEvent).deltaY)
        );
        let now = 0;
        const queued: Array<(time: number) => void> = [];
        const frames = {
            request: jest.fn((cb: (time: number) => void) => queued.push(cb)),
            cancel: jest.fn(),
            now: () => now,
        };
        bindTouchScroll(connection, frames);
        const touch = (type: string, y?: number) =>
            element.dispatchEvent(
                Object.assign(new Event(type, { cancelable: true }), {
                    touches: y === undefined ? [] : [{ clientY: y }],
                })
            );
        touch('touchstart', 300);
        now = 16;
        touch('touchmove', 284); // finger up 16 px in 16 ms = 1 px/ms → 1 line newer
        touch('touchend');
        expect(steps).toEqual([16]);
        let time = now;
        while (queued.length && time < 5000) {
            time += 16;
            queued.shift()!(time);
        }
        const glided = steps.length - 1;
        expect(glided).toBeGreaterThan(5); // the flick carried on…
        expect(glided).toBeLessThan(40); // …and stopped by itself
        expect(steps.every((d) => d === 16)).toBe(true);
    });

    it("sees ttyd's reconnect prompt and answers it with a real Enter key", () => {
        const { connection, element, term } = makeConnection();
        expect(waitingForReconnect(connection)).toBe(false);
        const overlay = document.createElement('div');
        overlay.textContent = 'Press ⏎ to Reconnect';
        element.appendChild(overlay);
        expect(waitingForReconnect(connection)).toBe(true);
        const keys: Array<[string, number]> = [];
        term.textarea.addEventListener('keydown', (event) =>
            keys.push([event.key, event.keyCode])
        );
        expect(pressKey(connection, 'escape')).toBe(true); // any strip key reconnects first
        expect(keys).toEqual([['Enter', 13]]);
        expect(term.input).not.toHaveBeenCalled();
        overlay.style.opacity = '0'; // "Reconnected" fades out the same node
        expect(waitingForReconnect(connection)).toBe(false);
        pressKey(connection, 'escape');
        expect(term.input).toHaveBeenCalledWith('\x1b', true);
        expect(reconnect(null)).toBe(false);
    });

    it('reads the screen as plain text and steps the font size', () => {
        const { connection } = makeConnection();
        expect(screenText(connection)).toBe(
            'first line\n\nthird\n' + '─'.repeat(12)
        );
        expect(nextFontSize(11, 1)).toBe(12);
        expect(nextFontSize(9, -1)).toBe(9);
        expect(nextFontSize(16, 1)).toBe(16);
        expect(nextFontSize(15, -1)).toBe(10); // unknown size → from the phone default
    });
});

describe('TerminalPage on a phone', () => {
    const originalFetch = global.fetch;
    const originalMatch = window.matchMedia;
    beforeEach(() => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: async () => ({
                enabled: true,
                upload_enabled: true,
                base_url: '/terminal-proxy/',
                default_project: { uid: 'project123', name: 'x' },
            }),
        });
        window.matchMedia = ((query: string) => ({
            matches: true,
            media: query,
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
        })) as unknown as typeof window.matchMedia;
    });
    afterEach(() => {
        global.fetch = originalFetch;
        window.matchMedia = originalMatch;
        jest.useRealTimers();
    });

    it('shows the key strip, keeps typing in the terminal itself, and has no text box', async () => {
        render(
            <TerminalProvider>
                <TerminalPage />
            </TerminalProvider>
        );
        const frame = (await screen.findByTitle(
            'Terminal'
        )) as HTMLIFrameElement;
        expect(frame).toHaveAttribute('src', '/terminal-proxy/');
        expect(screen.queryByRole('link')).toBeNull(); // no raw "open in new window" on phones
        const { term } = makeConnection();
        Object.assign(frame.contentWindow!, { term });
        fireEvent.load(frame);
        const esc = screen.getByRole('button', { name: 'Esc (stop)' });
        await waitFor(() => expect(esc).not.toBeDisabled());
        // typing stays in the terminal (no separate box, keyboard opens on tap)
        expect(screen.queryByRole('textbox')).toBeNull();
        expect(term.textarea.hasAttribute('inputmode')).toBe(false);
        expect(term.options.fontSize).toBe(11);
        expect(document.body.style.overflow).toBe('hidden'); // the page behind does not scroll

        jest.useFakeTimers();
        fireEvent.click(
            screen.getByRole('button', { name: 'Jump to the latest message' })
        );
        expect(term.input).toHaveBeenLastCalledWith('\x1b[1;5F', true);
        fireEvent.click(screen.getByRole('button', { name: 'Esc (stop)' }));
        expect(term.input).toHaveBeenLastCalledWith('\x1b', true);
        const resized = jest.fn();
        frame.contentWindow!.addEventListener('resize', resized); // ttyd listens in its own frame
        fireEvent.click(screen.getByRole('button', { name: 'Larger text' }));
        expect(term.options.fontSize).toBe(12);
        act(() => jest.advanceTimersByTime(300));
        expect(resized).toHaveBeenCalledTimes(2); // refit after xterm measured the new size
        frame.contentWindow!.removeEventListener('resize', resized);
        fireEvent.click(screen.getByRole('button', { name: 'Screen text' }));
        expect(screen.getByRole('dialog')).toHaveTextContent('first line');
    });

    it('pastes from the clipboard where allowed, otherwise through a paste box (no Enter)', async () => {
        render(
            <TerminalProvider>
                <TerminalPage />
            </TerminalProvider>
        );
        const frame = (await screen.findByTitle(
            'Terminal'
        )) as HTMLIFrameElement;
        const { term } = makeConnection();
        Object.assign(frame.contentWindow!, { term });
        fireEvent.load(frame);
        const pasteButton = screen.getByRole('button', { name: 'Paste' });
        await waitFor(() => expect(pasteButton).not.toBeDisabled());
        const original = Object.getOwnPropertyDescriptor(
            navigator,
            'clipboard'
        );
        try {
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: {
                    readText: jest
                        .fn()
                        .mockResolvedValue('kopyalanan\r\nmetin'),
                },
            });
            fireEvent.click(pasteButton);
            await waitFor(() =>
                expect(term.paste).toHaveBeenCalledWith('kopyalanan\nmetin')
            );
            expect(screen.queryByRole('dialog')).toBeNull();

            // page without a secure context (plain http): no clipboard API → the paste box
            Object.defineProperty(navigator, 'clipboard', {
                configurable: true,
                value: undefined,
            });
            fireEvent.click(pasteButton);
            const box = await screen.findByLabelText('Text to paste');
            expect(
                screen.getByRole('button', { name: 'Add to terminal' })
            ).toBeDisabled();
            fireEvent.change(box, { target: { value: 'elle yapıştırılan' } });
            fireEvent.click(
                screen.getByRole('button', { name: 'Add to terminal' })
            );
            expect(term.paste).toHaveBeenLastCalledWith('elle yapıştırılan');
            expect(screen.queryByRole('dialog')).toBeNull();
            expect(term.input).not.toHaveBeenCalledWith('\r', true); // nothing is sent by itself
        } finally {
            if (original)
                Object.defineProperty(navigator, 'clipboard', original);
            else
                delete (navigator as unknown as Record<string, unknown>)
                    .clipboard;
        }
    });

    it('reconnects by itself while ttyd waits, and when the page is shown again', async () => {
        jest.useFakeTimers(); // before render: the retry loop starts on mount
        render(
            <TerminalProvider>
                <TerminalPage />
            </TerminalProvider>
        );
        const frame = (await screen.findByTitle(
            'Terminal'
        )) as HTMLIFrameElement;
        const { term, element } = makeConnection();
        Object.assign(frame.contentWindow!, { term });
        fireEvent.load(frame);
        await waitFor(() =>
            expect(
                screen.getByRole('button', { name: 'Paste' })
            ).not.toBeDisabled()
        );
        const enters = jest.fn();
        term.textarea.addEventListener('keydown', (event) =>
            enters((event as KeyboardEvent).keyCode)
        );
        act(() => jest.advanceTimersByTime(3100));
        expect(enters).not.toHaveBeenCalled(); // connected: nothing is pressed
        const overlay = document.createElement('div');
        overlay.textContent = 'Press ⏎ to Reconnect';
        element.appendChild(overlay);
        act(() => {
            window.dispatchEvent(new Event('online'));
        });
        expect(enters).toHaveBeenCalledWith(13);
        act(() => jest.advanceTimersByTime(6100));
        expect(enters.mock.calls.length).toBeGreaterThanOrEqual(2); // keeps trying while it waits
        overlay.remove();
        const before = enters.mock.calls.length;
        act(() => jest.advanceTimersByTime(60000));
        expect(enters.mock.calls.length).toBe(before); // back online: stops
    });
});
