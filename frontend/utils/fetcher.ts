import appI18n from 'i18next';
export const fetcher = async (url: string) => {
    const response = await fetch(url, {
        credentials: 'include',
        headers: {
            Accept: 'application/json',
        },
    });

    if (!response.ok) {
        const errorData = await response.json();
        const error = new Error(
            errorData.error ||
                appI18n.t(
                    'ui.anErrorOccurredWhileFetchingTheData',
                    'An error occurred while fetching the data.'
                )
        );
        (error as any).info = errorData;
        (error as any).status = response.status;
        throw error;
    }

    return response.json();
};
