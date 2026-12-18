import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import TerminalPage from './TerminalPage';

import { TerminalVisibility } from './TerminalVisibility';

// Lives with the authenticated layout, including while its route is inactive.
const PersistentTerminal: React.FC = () => {
    const { pathname } = useLocation();
    const active = pathname === '/terminal';
    const [visited, setVisited] = useState(active);
    useEffect(() => {
        if (active) setVisited(true);
    }, [active]);
    if (!visited && !active) return null;
    return (
        <div
            aria-hidden={!active}
            style={
                active
                    ? undefined
                    : {
                          visibility: 'hidden',
                          position: 'absolute',
                          pointerEvents: 'none',
                          transform: 'translateX(-200vw)',
                          width: '100%',
                      }
            }
        >
            <TerminalVisibility.Provider value={active}>
                <TerminalPage />
            </TerminalVisibility.Provider>
        </div>
    );
};
export default PersistentTerminal;
