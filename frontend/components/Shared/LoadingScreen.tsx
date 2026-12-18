import appI18n from 'i18next';
import React from 'react';

const LoadingScreen: React.FC = () => (
    <div className="flex h-screen w-screen items-center justify-center">
        <div className="text-lg">
            {appI18n.t(
                'ui.loadingApplicationPleaseWait',
                'Loading application... Please wait.'
            )}
        </div>
    </div>
);

export default LoadingScreen;
