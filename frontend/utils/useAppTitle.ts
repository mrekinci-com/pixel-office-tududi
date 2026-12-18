import { useEffect, useState } from 'react';
import { fetchProfile } from './profileService';

export const useAppTitle = (initial?: string | null) => {
    const [title, setTitle] = useState(initial?.trim() || 'Tududi');
    useEffect(() => {
        let active = true;
        let receivedUpdate = false;
        const update = (value?: string | null) => {
            if (active) setTitle(value?.trim() || 'Tududi');
        };
        const changed = (event: Event) => {
            receivedUpdate = true;
            update((event as CustomEvent).detail);
        };
        window.addEventListener('appTitleChanged', changed);
        fetchProfile()
            .then((profile) => {
                if (!receivedUpdate) update(profile.app_title);
            })
            .catch(() => {});
        return () => {
            active = false;
            window.removeEventListener('appTitleChanged', changed);
        };
    }, []);
    useEffect(() => {
        document.title = title;
    }, [title]);
    return title;
};
