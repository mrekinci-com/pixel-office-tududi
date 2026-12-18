import type { TerminalConnection } from './TerminalBridge';

// Phone helpers for the terminal. A phone has no
// Esc/Tab/arrow/page keys, so the page offers a key strip that writes straight
// into the terminal through xterm's input API, plus touch scrolling for
// full-screen apps such as Claude Code. Text is typed into the terminal itself.

// Bytes a real keyboard would send (tmux accepts both cursor-key forms).
export const KEY_SEQUENCES = {
    escape: '\x1b',
    tab: '\t',
    shiftTab: '\x1b[Z',
    up: '\x1b[A',
    down: '\x1b[B',
    right: '\x1b[C',
    left: '\x1b[D',
    enter: '\r',
    ctrlC: '\x03',
    pageUp: '\x1b[5~',
    pageDown: '\x1b[6~',
    // Claude Code: "Jump to bottom (ctrl+End)"
    ctrlEnd: '\x1b[1;5F',
} as const;
export type TerminalKey = keyof typeof KEY_SEQUENCES;

export const FONT_SIZES = [9, 10, 11, 12, 13, 14, 16] as const;
export const DEFAULT_PHONE_FONT_SIZE = 11;
const FONT_KEY = 'terminal_phone_font_size';

export function sendKey(
    connection: TerminalConnection | null,
    key: TerminalKey
): boolean {
    const input = connection?.term.input;
    if (!connection || typeof input !== 'function') return false;
    input.call(connection.term, KEY_SEQUENCES[key], true);
    return true;
}

// Reconnecting: when the phone drops the
// connection (Safari in the background, network change) ttyd shows "Press ⏎ to
// Reconnect" and waits for a real Enter key (xterm onKey); a byte written with
// term.input never reaches it. The page recognises ttyd's own overlay and
// presses Enter on xterm's input element, which is what ttyd listens for.
export function waitingForReconnect(
    connection: TerminalConnection | null
): boolean {
    const element = connection?.term.element;
    if (!element) return false;
    return Array.from(element.children).some(
        (node) =>
            (node.textContent || '').includes('to Reconnect') &&
            (node as HTMLElement).style.opacity !== '0'
    );
}

export function reconnect(connection: TerminalConnection | null): boolean {
    const area = connection?.term.textarea;
    if (!connection || !area) return false;
    const KeyboardEventType =
        (connection.window as Window & { KeyboardEvent?: typeof KeyboardEvent })
            .KeyboardEvent || KeyboardEvent;
    const event = new KeyboardEventType('keydown', {
        key: 'Enter',
        code: 'Enter',
        bubbles: true,
        cancelable: true,
    });
    for (const name of ['keyCode', 'which'])
        Object.defineProperty(event, name, { get: () => 13 });
    area.dispatchEvent(event);
    return true;
}

// Any key from the page's strip reconnects first when ttyd waits for it.
export function pressKey(
    connection: TerminalConnection | null,
    key: TerminalKey
): boolean {
    return waitingForReconnect(connection)
        ? reconnect(connection)
        : sendKey(connection, key);
}

// Pasting on a phone: the terminal's input is a hidden field,
// so iOS shows no "Paste" menu on it. The page reads the clipboard itself where
// the browser allows it (https, after the user's tap) and otherwise offers a
// small box to paste into. The text goes in as a paste, without Enter.
export function pasteText(
    connection: TerminalConnection | null,
    text: string
): boolean {
    const normalized = text.replace(/\r\n?/g, '\n');
    if (!connection || !normalized) return false;
    connection.term.paste(normalized);
    return true;
}

export async function readClipboardText(
    clipboard: Pick<Clipboard, 'readText'> | undefined = typeof navigator !==
    'undefined'
        ? navigator.clipboard
        : undefined
): Promise<string | null> {
    if (!clipboard || typeof clipboard.readText !== 'function') return null;
    try {
        return await clipboard.readText();
    } catch {
        return null; // refused or not a secure page (plain HTTP)
    }
}

function cellHeight(connection: TerminalConnection): number {
    const { term } = connection;
    const height = term.element?.clientHeight || 0;
    return term.rows && height ? height / term.rows : 16;
}

const tracksMouse = (connection: TerminalConnection) => {
    const mode = connection.term.modes?.mouseTrackingMode;
    return !!mode && mode !== 'none';
};

// Scrolling. Claude Code draws a full screen and tracks the mouse; it scrolls
// its conversation a line per wheel step and a page per PgUp/PgDn. Wheel steps
// reach it through tmux only with `set -g mouse on` (with
// mouse off it says "tmux detected · scroll with PgUp/PgDn"). A plain shell
// scrolls xterm's own history instead. Negative = towards older text.

// One wheel event per line: xterm reports each event as one wheel step to a
// program that tracks the mouse, and scrolls its own history otherwise.
export function scrollLines(
    connection: TerminalConnection | null,
    lines: number
): boolean {
    const element = connection?.term.element;
    if (!connection || !element || !lines) return false;
    const WheelEventType =
        (connection.window as Window & { WheelEvent?: typeof WheelEvent })
            .WheelEvent || WheelEvent;
    const box = element.getBoundingClientRect();
    const deltaY = Math.sign(lines) * cellHeight(connection);
    for (let i = 0; i < Math.abs(lines); i += 1) {
        element.dispatchEvent(
            new WheelEventType('wheel', {
                deltaY,
                deltaMode: 0,
                clientX: box.left + box.width / 2,
                clientY: box.top + box.height / 2,
                bubbles: true,
                cancelable: true,
            })
        );
    }
    return true;
}

export function scrollPage(
    connection: TerminalConnection | null,
    direction: -1 | 1
): boolean {
    if (!connection) return false;
    if (tracksMouse(connection))
        return sendKey(connection, direction < 0 ? 'pageUp' : 'pageDown');
    const term = connection.term as TerminalConnection['term'] & {
        scrollPages?: (n: number) => void;
    };
    if (typeof term.scrollPages !== 'function') return false;
    term.scrollPages(direction);
    return true;
}

// xterm scrolls by touch only while no program tracks the mouse; there a
// vertical swipe becomes wheel steps, one per text line the finger travels,
// and a quick flick keeps gliding and slows down like a phone list.
const GLIDE_MIN_SPEED = 0.3; // px per ms at release
const GLIDE_STOP_SPEED = 0.05;
const GLIDE_FRICTION = 0.95; // per 16 ms frame
const GLIDE_MAX_MS = 1500;

type Frames = {
    request: (callback: (time: number) => void) => number;
    cancel: (handle: number) => void;
    now: () => number;
};

export function bindTouchScroll(
    connection: TerminalConnection,
    frames: Frames = {
        request: (callback) =>
            connection.window.requestAnimationFrame(callback),
        cancel: (handle) => connection.window.cancelAnimationFrame(handle),
        now: () => connection.window.performance.now(),
    }
): () => void {
    const element = connection.term.element;
    if (!element) return () => {};
    let lastY: number | null = null;
    let lastTime = 0;
    let speed = 0; // px per ms, positive = finger moving down
    let carried = 0;
    let glide = 0;
    const stopGlide = () => {
        if (glide) frames.cancel(glide);
        glide = 0;
    };
    // finger down = older text (like any phone list) = wheel up
    const travel = (dy: number) => {
        carried += dy;
        const step = cellHeight(connection);
        const lines = Math.trunc(carried / step);
        if (lines) {
            carried -= lines * step;
            scrollLines(connection, -lines);
        }
    };
    const onStart = (event: TouchEvent) => {
        stopGlide();
        lastY = event.touches.length === 1 ? event.touches[0].clientY : null;
        lastTime = frames.now();
        speed = 0;
        carried = 0;
    };
    const onMove = (event: TouchEvent) => {
        if (
            lastY === null ||
            event.touches.length !== 1 ||
            !tracksMouse(connection)
        )
            return;
        const y = event.touches[0].clientY;
        const time = frames.now();
        const dy = y - lastY;
        if (time > lastTime)
            speed = 0.8 * (dy / (time - lastTime)) + 0.2 * speed;
        lastY = y;
        lastTime = time;
        travel(dy);
        event.preventDefault();
    };
    const onEnd = () => {
        const flick =
            lastY !== null &&
            Math.abs(speed) >= GLIDE_MIN_SPEED &&
            tracksMouse(connection);
        lastY = null;
        if (!flick) {
            carried = 0;
            return;
        }
        let velocity = speed;
        let previous = frames.now();
        const started = previous;
        const tick = (time: number) => {
            const elapsed = Math.max(0, time - previous);
            previous = time;
            travel(velocity * elapsed);
            velocity *= Math.pow(GLIDE_FRICTION, elapsed / 16);
            glide =
                Math.abs(velocity) > GLIDE_STOP_SPEED &&
                time - started < GLIDE_MAX_MS
                    ? frames.request(tick)
                    : 0;
        };
        glide = frames.request(tick);
    };
    element.addEventListener('touchstart', onStart, { passive: true });
    element.addEventListener('touchmove', onMove, { passive: false });
    element.addEventListener('touchend', onEnd, { passive: true });
    element.addEventListener('touchcancel', onEnd, { passive: true });
    return () => {
        stopGlide();
        element.removeEventListener('touchstart', onStart);
        element.removeEventListener('touchmove', onMove);
        element.removeEventListener('touchend', onEnd);
        element.removeEventListener('touchcancel', onEnd);
    };
}

export function readFontSize(
    fallback: number = DEFAULT_PHONE_FONT_SIZE
): number {
    try {
        const value = Number(localStorage.getItem(FONT_KEY));
        return (FONT_SIZES as readonly number[]).includes(value)
            ? value
            : fallback;
    } catch {
        return fallback;
    }
}

export function storeFontSize(size: number): void {
    try {
        localStorage.setItem(FONT_KEY, String(size));
    } catch {
        // The size still applies for this visit.
    }
}

export function nextFontSize(size: number, step: 1 | -1): number {
    const sizes = FONT_SIZES as readonly number[];
    const index = sizes.indexOf(size);
    const from = index === -1 ? sizes.indexOf(DEFAULT_PHONE_FONT_SIZE) : index;
    return sizes[Math.min(sizes.length - 1, Math.max(0, from + step))];
}

// ttyd refits the terminal to its frame on the frame's resize event. xterm
// measures the new character size on its next render, so the refit waits a
// moment (twice, for slow phones).
export const REFIT_DELAYS_MS = [60, 300];
export function applyFontSize(
    connection: TerminalConnection | null,
    size: number,
    schedule: (callback: () => void, ms: number) => unknown = setTimeout
): void {
    const term = connection?.term;
    if (!term?.options || term.options.fontSize === size) return;
    term.options.fontSize = size;
    const target = connection.window;
    const EventType =
        (target as Window & { Event?: typeof Event }).Event || Event;
    for (const ms of REFIT_DELAYS_MS) {
        schedule(() => target.dispatchEvent(new EventType('resize')), ms);
    }
}

// The lines on screen as plain text, for selecting and copying on a phone.
export function screenText(connection: TerminalConnection | null): string {
    const term = connection?.term;
    const buffer = term?.buffer?.active;
    if (!term || !buffer || !term.rows) return '';
    const lines: string[] = [];
    for (let y = buffer.viewportY; y < buffer.viewportY + term.rows; y += 1) {
        lines.push(buffer.getLine(y)?.translateToString(true) ?? '');
    }
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    // full-width rules would wrap into several lines on a phone
    return lines.join('\n').replace(/[─━═]{12,}/g, (rule) => rule.slice(0, 12));
}
