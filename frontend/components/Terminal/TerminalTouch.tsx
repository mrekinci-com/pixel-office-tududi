import { TerminalVisibility } from './TerminalVisibility';
import TerminalAIAccounts from './TerminalAIAccounts';
import React, { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import {
    ChevronDoubleDownIcon,
    ChevronDoubleUpIcon,
    DocumentTextIcon,
    PaperClipIcon,
    PhotoIcon,
    XMarkIcon,
} from '@heroicons/react/24/outline';
import type { useTerminalBridge } from './TerminalBridge';
import {
    applyFontSize,
    bindTouchScroll,
    nextFontSize,
    pasteText,
    pressKey,
    readClipboardText,
    reconnect,
    readFontSize,
    screenText,
    scrollPage,
    storeFontSize,
    TerminalKey,
    waitingForReconnect,
} from './mobileTerminal';
import {
    usePhoneTerminalPage,
    useVisualViewport,
} from './useMobileTerminalLayout';

type Bridge = ReturnType<typeof useTerminalBridge>;
type Translate = (key: string, fallback: string) => string;

const NAVBAR_HEIGHT = 64; // the app's fixed top bar (h-16)
const TABLET_FONT_SIZE = 14;

const toolBase =
    'inline-flex shrink-0 items-center justify-center gap-1 h-9 min-w-[2.25rem] px-2 rounded-md text-sm text-gray-100 disabled:opacity-40';
const toolButton = `${toolBase} bg-gray-800 active:bg-gray-700`;
const keyButton =
    'shrink-0 h-10 min-w-[2.75rem] px-2.5 rounded-md bg-gray-800 text-[15px] font-medium text-gray-100 active:bg-blue-600 disabled:opacity-40';
// Buttons must not take the focus from the terminal, or the phone keyboard
// closes after every key.
const keepFocus = (event: React.MouseEvent) => event.preventDefault();

// Font size and screen text; typing goes straight into the terminal.
export function useTouchTerminal(bridge: Bridge, phone: boolean) {
    const [fontSize, setFontSize] = useState(() =>
        phone ? readFontSize() : readFontSize(TABLET_FONT_SIZE)
    );
    const { connectionRef, connectionVersion } = bridge;

    useEffect(() => {
        const connection = connectionRef.current;
        if (!connection) return;
        return bindTouchScroll(connection);
    }, [connectionVersion, connectionRef]);

    useEffect(() => {
        applyFontSize(connectionRef.current, fontSize);
    }, [fontSize, connectionVersion, connectionRef]);

    // Reconnect by itself when the page is shown again or the network returns,
    // and keep trying (3 s, doubling to 30 s) while ttyd waits for Enter.
    useEffect(() => {
        let attempts = 0;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const check = () => {
            if (document.visibilityState === 'hidden') return;
            const connection = connectionRef.current;
            if (connection && waitingForReconnect(connection)) {
                attempts += 1;
                reconnect(connection);
            } else {
                attempts = 0;
            }
        };
        const loop = () => {
            timer = setTimeout(
                () => {
                    check();
                    loop();
                },
                Math.min(30000, 3000 * 2 ** Math.min(attempts, 4))
            );
        };
        const now = () => check();
        document.addEventListener('visibilitychange', now);
        window.addEventListener('pageshow', now);
        window.addEventListener('online', now);
        window.addEventListener('focus', now);
        loop();
        return () => {
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', now);
            window.removeEventListener('pageshow', now);
            window.removeEventListener('online', now);
            window.removeEventListener('focus', now);
        };
    }, [connectionRef]);

    return {
        connected: connectionVersion > 0 && !!connectionRef.current,
        fontSize,
        changeFont: (step: 1 | -1) =>
            setFontSize((size) => {
                const next = nextFontSize(size, step);
                storeFontSize(next);
                return next;
            }),
        readScreen: () => screenText(connectionRef.current),
    };
}

const KEYS: Array<{ key: TerminalKey; label: string; name: [string, string] }> =
    [
        { key: 'escape', label: 'Esc', name: ['keyEscape', 'Esc (stop)'] },
        { key: 'up', label: '↑', name: ['keyUp', 'Up arrow'] },
        { key: 'down', label: '↓', name: ['keyDown', 'Down arrow'] },
        { key: 'enter', label: '⏎', name: ['keyEnter', 'Enter'] },
        { key: 'left', label: '←', name: ['keyLeft', 'Left arrow'] },
        { key: 'right', label: '→', name: ['keyRight', 'Right arrow'] },
        { key: 'tab', label: 'Tab', name: ['keyTab', 'Tab'] },
        {
            key: 'shiftTab',
            label: '⇧Tab',
            name: ['keyShiftTab', 'Shift+Tab (change mode)'],
        },
        { key: 'ctrlC', label: 'Ctrl C', name: ['keyCtrlC', 'Ctrl+C'] },
    ];

export const TerminalKeyStrip: React.FC<{
    bridge: Bridge;
    connected: boolean;
    t: Translate;
}> = ({ bridge, connected, t }) => {
    const [pasting, setPasting] = useState(false);
    const paste = async () => {
        if (waitingForReconnect(bridge.connectionRef.current)) {
            reconnect(bridge.connectionRef.current);
            return;
        }
        const text = await readClipboardText();
        if (text) pasteText(bridge.connectionRef.current, text);
        else setPasting(true);
    };
    return (
        <div
            role="toolbar"
            aria-label={t('mobile.keys', 'Terminal keys')}
            className="flex shrink-0 gap-1.5 overflow-x-auto px-2 py-1.5 bg-gray-900 border-t border-gray-800 [scrollbar-width:none]"
        >
            <button
                type="button"
                disabled={!connected}
                onMouseDown={keepFocus}
                onClick={paste}
                className={keyButton}
            >
                {t('mobile.paste', 'Paste')}
            </button>
            {pasting && (
                <TerminalPasteDialog
                    t={t}
                    onClose={() => setPasting(false)}
                    onPaste={(text) => {
                        pasteText(bridge.connectionRef.current, text);
                        setPasting(false);
                        bridge.connectionRef.current?.term.focus();
                    }}
                />
            )}
            {KEYS.map(({ key, label, name }) => (
                <button
                    key={key}
                    type="button"
                    disabled={!connected}
                    aria-label={t(`mobile.${name[0]}`, name[1])}
                    onMouseDown={keepFocus}
                    onClick={() => pressKey(bridge.connectionRef.current, key)}
                    className={keyButton}
                >
                    {label}
                </button>
            ))}
            <button
                type="button"
                disabled={!connected}
                aria-label={t('mobile.scrollUp', 'Scroll up')}
                onMouseDown={keepFocus}
                onClick={() =>
                    waitingForReconnect(bridge.connectionRef.current)
                        ? reconnect(bridge.connectionRef.current)
                        : scrollPage(bridge.connectionRef.current, -1)
                }
                className={keyButton}
            >
                <ChevronDoubleUpIcon className="mx-auto h-5 w-5" />
            </button>
            <button
                type="button"
                disabled={!connected}
                aria-label={t('mobile.scrollDown', 'Scroll down')}
                onMouseDown={keepFocus}
                onClick={() =>
                    waitingForReconnect(bridge.connectionRef.current)
                        ? reconnect(bridge.connectionRef.current)
                        : scrollPage(bridge.connectionRef.current, 1)
                }
                className={keyButton}
            >
                <ChevronDoubleDownIcon className="mx-auto h-5 w-5" />
            </button>
            <button
                type="button"
                disabled={!connected}
                aria-label={t(
                    'mobile.keyCtrlEnd',
                    'Jump to the latest message'
                )}
                onMouseDown={keepFocus}
                onClick={() =>
                    pressKey(bridge.connectionRef.current, 'ctrlEnd')
                }
                className={keyButton}
            >
                {t('mobile.keyCtrlEndLabel', 'End')}
            </button>
        </div>
    );
};

// Shown when the page may not read the clipboard: the phone's own "Paste"
// works in this box, then the text goes into the terminal.
export const TerminalPasteDialog: React.FC<{
    t: Translate;
    onClose: () => void;
    onPaste: (text: string) => void;
}> = ({ t, onClose, onPaste }) => {
    const [text, setText] = useState('');
    const visible = useContext(TerminalVisibility);
    if (!visible) return null;
    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-label={t('mobile.pasteTitle', 'Paste text')}
            className="fixed inset-0 z-[80] flex items-start justify-center bg-black/60 px-3 pt-16"
        >
            <div className="w-full max-w-lg rounded-xl bg-gray-900 p-3 text-gray-100 shadow-xl">
                <div className="mb-1 text-sm font-medium">
                    {t('mobile.pasteTitle', 'Paste text')}
                </div>
                <p className="mb-2 text-xs text-gray-400">
                    {t(
                        'mobile.pasteHint',
                        'Touch and hold in the box, choose Paste, then add it to the terminal.'
                    )}
                </p>
                <textarea
                    autoFocus
                    rows={4}
                    value={text}
                    aria-label={t('mobile.pasteBox', 'Text to paste')}
                    onChange={(event) => setText(event.target.value)}
                    className="w-full resize-none rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-base text-gray-100 focus:border-blue-500 focus:outline-none"
                />
                <div className="mt-2 flex justify-end gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className={toolButton}
                    >
                        {t('mobile.pasteCancel', 'Cancel')}
                    </button>
                    <button
                        type="button"
                        disabled={!text}
                        onClick={() => onPaste(text)}
                        className="inline-flex h-9 items-center rounded-md bg-blue-600 px-3 text-sm font-medium text-white active:bg-blue-700 disabled:bg-gray-700 disabled:text-gray-400"
                    >
                        {t('mobile.pasteAdd', 'Add to terminal')}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export const TerminalTextView: React.FC<{
    text: string;
    onClose: () => void;
    t: Translate;
}> = ({ text, onClose, t }) => {
    const preRef = useRef<HTMLPreElement>(null);
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            return;
        } catch {
            // Older/insecure pages: select the text so the user can copy it.
        }
        const pre = preRef.current;
        const selection = window.getSelection();
        if (pre && selection) {
            const range = document.createRange();
            range.selectNodeContents(pre);
            selection.removeAllRanges();
            selection.addRange(range);
            try {
                setCopied(document.execCommand('copy'));
            } catch {
                setCopied(false);
            }
        }
    };
    // A portal: the phone terminal is its own stacking layer under the app bar,
    // so the dialog must sit outside it to cover the whole screen.
    const visible = useContext(TerminalVisibility);
    if (!visible) return null;
    return createPortal(
        <div
            role="dialog"
            aria-modal="true"
            aria-label={t('mobile.screenText', 'Screen text')}
            className="fixed inset-0 z-[80] flex flex-col bg-gray-950 text-gray-100"
        >
            <div className="flex shrink-0 items-center gap-2 px-3 py-2 border-b border-gray-800">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                    {t('mobile.screenText', 'Screen text')}
                </span>
                <button type="button" onClick={copy} className={toolButton}>
                    {copied
                        ? t('mobile.copied', 'Copied')
                        : t('mobile.copyAll', 'Copy all')}
                </button>
                <button
                    type="button"
                    onClick={onClose}
                    aria-label={t('mobile.closeText', 'Close')}
                    className={toolButton}
                >
                    <XMarkIcon className="h-5 w-5" />
                </button>
            </div>
            <p className="shrink-0 px-3 pt-2 text-xs text-gray-400">
                {t(
                    'mobile.screenTextHint',
                    'Touch and hold to select a part, or copy everything.'
                )}
            </p>
            <pre
                ref={preRef}
                className="flex-1 overflow-auto whitespace-pre-wrap break-words px-3 py-2 font-mono text-[13px] leading-5 select-text"
            >
                {text || t('mobile.screenEmpty', 'The screen is empty.')}
            </pre>
        </div>,
        document.body
    );
};

interface ToolbarProps {
    bridge: Bridge;
    touch: ReturnType<typeof useTouchTerminal>;
    title: string;
    uploadEnabled: boolean;
    onShowText: () => void;
    onClose?: () => void;
    t: Translate;
}

export const TerminalToolbar: React.FC<ToolbarProps> = ({
    bridge,
    touch,
    title,
    uploadEnabled,
    onShowText,
    onClose,
    t,
}) => {
    const imageRef = useRef<HTMLInputElement>(null);
    const fileRef = useRef<HTMLInputElement>(null);
    const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
        bridge.uploadFiles(Array.from(event.currentTarget.files || []));
        event.currentTarget.value = '';
    };
    return (
        <div className="flex shrink-0 items-center gap-1.5 px-2 py-1.5 bg-gray-900 border-b border-gray-800 text-gray-100">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {title}
            </span>
            <button
                type="button"
                onClick={() => touch.changeFont(-1)}
                aria-label={t('mobile.fontSmaller', 'Smaller text')}
                className={toolButton}
            >
                A−
            </button>
            <button
                type="button"
                onClick={() => touch.changeFont(1)}
                aria-label={t('mobile.fontLarger', 'Larger text')}
                className={toolButton}
            >
                A+
            </button>
            <button
                type="button"
                disabled={!touch.connected}
                onClick={onShowText}
                aria-label={t('mobile.screenText', 'Screen text')}
                className={toolButton}
            >
                <DocumentTextIcon className="h-5 w-5" />
            </button>
            {uploadEnabled && (
                <>
                    <input
                        ref={imageRef}
                        type="file"
                        accept="image/*"
                        multiple
                        hidden
                        aria-label={t('terminal.selectImages', 'Select images')}
                        onChange={pick}
                    />
                    <button
                        type="button"
                        disabled={bridge.isUploading}
                        onClick={() => imageRef.current?.click()}
                        aria-label={t('terminal.addImage', 'Add image')}
                        className={toolButton}
                    >
                        <PhotoIcon className="h-5 w-5" />
                    </button>
                    <input
                        ref={fileRef}
                        type="file"
                        accept=".zip,application/zip,application/x-zip-compressed,.md,.markdown,text/markdown"
                        multiple
                        hidden
                        aria-label={t(
                            'terminal.selectFiles',
                            'Select ZIP or Markdown files'
                        )}
                        onChange={pick}
                    />
                    <button
                        type="button"
                        disabled={bridge.isUploading}
                        onClick={() => fileRef.current?.click()}
                        aria-label={t('terminal.addFile', 'Add file')}
                        className={toolButton}
                    >
                        <PaperClipIcon className="h-5 w-5" />
                    </button>
                </>
            )}
            {onClose && (
                <button
                    type="button"
                    onClick={onClose}
                    aria-label={t('terminal.close', 'Close terminal panel')}
                    className={toolButton}
                >
                    <XMarkIcon className="h-5 w-5" />
                </button>
            )}
        </div>
    );
};

// Upload messages show for a few seconds above the key strip.
const StatusLine: React.FC<{ status: string }> = ({ status }) => {
    const [visible, setVisible] = useState('');
    useEffect(() => {
        setVisible(status);
        if (!status) return;
        const timer = setTimeout(() => setVisible(''), 5000);
        return () => clearTimeout(timer);
    }, [status]);
    if (!visible) return null;
    return (
        <div
            role="status"
            aria-live="polite"
            className="shrink-0 px-3 py-1 bg-gray-900 text-xs text-gray-300"
        >
            {visible}
        </div>
    );
};

// Key strip under a terminal that keeps its own header (the project panel on
// a tablet).
export const TerminalTouchControls: React.FC<{ bridge: Bridge }> = ({
    bridge,
}) => {
    const { t: translate } = useTranslation();
    const t: Translate = (key, fallback) =>
        translate(`terminal.${key}`, fallback);
    const touch = useTouchTerminal(bridge, false);
    return (
        <>
            <TerminalKeyStrip
                bridge={bridge}
                connected={touch.connected}
                t={t}
            />
        </>
    );
};

interface Props {
    bridge: Bridge;
    url: string;
    title: string;
    uploadEnabled: boolean;
    phone: boolean;
    onClose?: () => void;
}

// The terminal for touch screens. On a phone it fills the screen under the
// app bar and follows the on-screen keyboard (the app bar is covered while
// the keyboard is open); on a tablet it sits in the page like on a desktop.
const TerminalTouch: React.FC<Props> = ({
    bridge,
    url,
    title,
    uploadEnabled,
    phone,
    onClose,
}) => {
    const { t: translate } = useTranslation();
    const t: Translate = (key, fallback) =>
        key.startsWith('mobile.')
            ? translate(`terminal.${key}`, fallback)
            : translate(key, fallback);
    const touch = useTouchTerminal(bridge, phone);
    const viewport = useVisualViewport(phone);
    const active = useContext(TerminalVisibility);
    usePhoneTerminalPage(phone && active);
    const [text, setText] = useState<string | null>(null);
    const keyboard = phone && viewport.keyboardOpen;
    const top = viewport.offsetTop + (keyboard ? 0 : NAVBAR_HEIGHT);
    const height = viewport.height - (keyboard ? 0 : NAVBAR_HEIGHT);

    return (
        <section
            ref={bridge.dropZoneRef}
            aria-label={title}
            style={phone ? { top, height } : undefined}
            className={
                phone
                    ? `fixed inset-x-0 flex flex-col overflow-hidden bg-gray-950 ${keyboard ? 'z-[60]' : 'z-30'}`
                    : 'flex flex-col w-full h-[calc(100dvh-6rem)] overflow-hidden rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-950'
            }
        >
            {!keyboard && (
                <TerminalToolbar
                    bridge={bridge}
                    touch={touch}
                    title={title}
                    uploadEnabled={uploadEnabled}
                    onShowText={() => setText(touch.readScreen())}
                    onClose={onClose}
                    t={t}
                />
            )}
            <TerminalAIAccounts bridge={bridge}>
                <iframe
                    ref={bridge.iframeRef}
                    onLoad={bridge.onLoad}
                    referrerPolicy="no-referrer"
                    title={title}
                    src={url}
                    className="w-full flex-1 min-h-0 border-0 bg-black"
                    allow="clipboard-read; clipboard-write"
                />
            </TerminalAIAccounts>
            <StatusLine status={bridge.status} />
            <TerminalKeyStrip
                bridge={bridge}
                connected={touch.connected}
                t={t}
            />
            {text !== null && (
                <TerminalTextView
                    text={text}
                    onClose={() => setText(null)}
                    t={t}
                />
            )}
        </section>
    );
};

export default TerminalTouch;
