import { useEffect, useState } from 'react';

// Phone layout below Tailwind's md breakpoint; any coarse pointer (phone,
// tablet) also gets the key strip.
const PHONE_QUERY = '(max-width: 767px)';
const TOUCH_QUERY = '(pointer: coarse)';

function matches(query: string): boolean {
    return typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function'
        ? window.matchMedia(query).matches
        : false;
}

function useMediaQuery(query: string): boolean {
    const [value, setValue] = useState(() => matches(query));
    useEffect(() => {
        if (typeof window.matchMedia !== 'function') return;
        const list = window.matchMedia(query);
        const update = () => setValue(list.matches);
        update();
        list.addEventListener?.('change', update);
        return () => list.removeEventListener?.('change', update);
    }, [query]);
    return value;
}

export function useTerminalDevice(): { phone: boolean; touch: boolean } {
    const phone = useMediaQuery(PHONE_QUERY);
    const coarse = useMediaQuery(TOUCH_QUERY);
    return { phone, touch: phone || coarse };
}

export interface VisualViewportBox {
    height: number;
    offsetTop: number;
    keyboardOpen: boolean;
}

// The part of the page the user actually sees. On iPhone the on-screen
// keyboard shrinks only the visual viewport (100vh/100dvh stay the same), so
// the phone terminal sizes itself from this.
export function readVisualViewport(win: Window = window): VisualViewportBox {
    const vv = win.visualViewport;
    const height = vv ? vv.height : win.innerHeight;
    return {
        height,
        offsetTop: vv ? vv.offsetTop : 0,
        keyboardOpen: win.innerHeight - height > 120,
    };
}

export function useVisualViewport(active: boolean): VisualViewportBox {
    const [box, setBox] = useState<VisualViewportBox>(() =>
        readVisualViewport()
    );
    useEffect(() => {
        if (!active) return;
        const vv = window.visualViewport;
        let frame = 0;
        const update = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => setBox(readVisualViewport()));
        };
        update();
        vv?.addEventListener('resize', update);
        vv?.addEventListener('scroll', update);
        window.addEventListener('resize', update);
        return () => {
            cancelAnimationFrame(frame);
            vv?.removeEventListener('resize', update);
            vv?.removeEventListener('scroll', update);
            window.removeEventListener('resize', update);
        };
    }, [active]);
    return box;
}

// While the phone terminal is open: Safari zooms into a focused text field
// whose font is under 16 px (the terminal's own hidden input), which pushed
// the page sideways and broke the keyboard layout on a phone.
// maximum-scale stops that zoom (pinch zoom stays possible on iOS), and the
// page behind the terminal must not scroll when the keyboard opens.
export function usePhoneTerminalPage(active: boolean): void {
    useEffect(() => {
        if (!active) return;
        const meta = document.querySelector<HTMLMetaElement>(
            'meta[name="viewport"]'
        );
        const before = meta?.getAttribute('content') ?? null;
        meta?.setAttribute(
            'content',
            'width=device-width, initial-scale=1.0, maximum-scale=1.0'
        );
        const root = document.documentElement;
        const body = document.body;
        const saved = [
            root.style.overflow,
            body.style.overflow,
            body.style.overscrollBehavior,
        ];
        root.style.overflow = 'hidden';
        body.style.overflow = 'hidden';
        body.style.overscrollBehavior = 'none';
        return () => {
            if (meta && before !== null) meta.setAttribute('content', before);
            [
                root.style.overflow,
                body.style.overflow,
                body.style.overscrollBehavior,
            ] = saved;
        };
    }, [active]);
}
