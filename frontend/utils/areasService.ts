import appI18n from 'i18next';
import { Area } from '../entities/Area';
import { handleAuthResponse } from './authUtils';
import { getApiPath } from '../config/paths';

export const fetchAreas = async (): Promise<Area[]> => {
    const response = await fetch(getApiPath('areas'), {
        credentials: 'include',
        headers: {
            Accept: 'application/json',
        },
    });
    await handleAuthResponse(
        response,
        appI18n.t('ui.failedToFetchAreas', 'Failed to fetch areas.')
    );
    return await response.json();
};

export const createArea = async (areaData: Partial<Area>): Promise<Area> => {
    const response = await fetch(getApiPath('areas'), {
        method: 'POST',
        credentials: 'include',
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
        },
        body: JSON.stringify(areaData),
    });

    await handleAuthResponse(
        response,
        appI18n.t('ui.failedToCreateArea', 'Failed to create area.')
    );
    return await response.json();
};

export const updateArea = async (
    areaUid: string,
    areaData: Partial<Area>
): Promise<Area> => {
    const response = await fetch(getApiPath(`areas/${areaUid}`), {
        method: 'PATCH',
        credentials: 'include',
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
        },
        body: JSON.stringify(areaData),
    });

    await handleAuthResponse(
        response,
        appI18n.t('ui.failedToUpdateArea', 'Failed to update area.')
    );
    return await response.json();
};

export const deleteArea = async (areaUid: string): Promise<void> => {
    const response = await fetch(getApiPath(`areas/${areaUid}`), {
        method: 'DELETE',
        credentials: 'include',
        headers: {
            Accept: 'application/json',
        },
    });

    await handleAuthResponse(
        response,
        appI18n.t('ui.failedToDeleteArea', 'Failed to delete area.')
    );
};
