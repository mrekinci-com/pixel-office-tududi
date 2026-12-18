import appI18n from 'i18next';
import {
    TaskEvent,
    TaskCompletionTime,
    ProductivityMetrics,
    CompletionAnalyticsResponse,
    TaskActivitySummary,
} from '../entities/TaskEvent';

const API_BASE = '/api';

/**
 * Get task timeline (all events for a specific task)
 */
export const getTaskTimeline = async (
    taskUid: string
): Promise<TaskEvent[]> => {
    const response = await fetch(`${API_BASE}/task/${taskUid}/timeline`, {
        credentials: 'include',
    });

    if (!response.ok) {
        throw new Error(
            appI18n.t(
                'ui.timelineError',
                'Failed to fetch task timeline: {{value0}}',
                { value0: response.statusText }
            )
        );
    }

    return response.json();
};

/**
 * Get task completion time analytics
 */
export const getTaskCompletionTime = async (
    taskUid: string
): Promise<TaskCompletionTime | null> => {
    const response = await fetch(
        `${API_BASE}/task/${taskUid}/completion-time`,
        {
            credentials: 'include',
        }
    );

    if (response.status === 404) {
        return null;
    }

    if (!response.ok) {
        throw new Error(
            appI18n.t(
                'ui.completionTimeError',
                'Failed to fetch task completion time: {{value0}}',
                { value0: response.statusText }
            )
        );
    }

    return response.json();
};

/**
 * Get user productivity metrics
 */
export const getUserProductivityMetrics = async (
    startDate?: string,
    endDate?: string
): Promise<ProductivityMetrics> => {
    const params = new URLSearchParams();

    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);

    const response = await fetch(
        `${API_BASE}/user/productivity-metrics?${params}`,
        {
            credentials: 'include',
        }
    );

    if (!response.ok) {
        throw new Error(
            appI18n.t(
                'ui.productivityMetricsError',
                'Failed to fetch productivity metrics: {{value0}}',
                { value0: response.statusText }
            )
        );
    }

    return response.json();
};

/**
 * Get user activity summary
 */
export const getUserActivitySummary = async (
    startDate: string,
    endDate: string
): Promise<TaskActivitySummary[]> => {
    const params = new URLSearchParams({
        startDate,
        endDate,
    });

    const response = await fetch(
        `${API_BASE}/user/activity-summary?${params}`,
        {
            credentials: 'include',
        }
    );

    if (!response.ok) {
        throw new Error(
            appI18n.t(
                'ui.activitySummaryError',
                'Failed to fetch activity summary: {{value0}}',
                { value0: response.statusText }
            )
        );
    }

    return response.json();
};

/**
 * Get completion analytics for multiple tasks
 */
export const getCompletionAnalytics = async (
    options: {
        limit?: number;
        offset?: number;
        projectUid?: string;
    } = {}
): Promise<CompletionAnalyticsResponse> => {
    const params = new URLSearchParams();

    if (options.limit) params.append('limit', options.limit.toString());
    if (options.offset) params.append('offset', options.offset.toString());
    if (options.projectUid) params.append('projectUid', options.projectUid);

    const response = await fetch(
        `${API_BASE}/tasks/completion-analytics?${params}`,
        {
            credentials: 'include',
        }
    );

    if (!response.ok) {
        throw new Error(
            appI18n.t(
                'ui.completionAnalyticsError',
                'Failed to fetch completion analytics: {{value0}}',
                { value0: response.statusText }
            )
        );
    }

    return response.json();
};

/**
 * Format duration for display
 */
export const formatDuration = (hours: number): string => {
    const language = appI18n.language || 'en';
    const unit = (value: number, name: 'minute' | 'hour' | 'day') =>
        new Intl.NumberFormat(language, {
            style: 'unit',
            unit: name,
            unitDisplay: 'short',
        }).format(value);
    if (hours < 1) return unit(Math.round(hours * 60), 'minute');
    if (hours < 24) {
        const h = Math.floor(hours);
        const m = Math.round((hours - h) * 60);
        return m > 0
            ? `${unit(h, 'hour')} ${unit(m, 'minute')}`
            : unit(h, 'hour');
    }
    const days = Math.floor(hours / 24);
    const h = Math.floor(hours % 24);
    return h > 0
        ? `${unit(days, 'day')} ${unit(h, 'hour')}`
        : unit(days, 'day');
};

/**
 * Get human-readable event type
 */
export const getEventTypeLabel = (eventType: string): string => {
    const labels: Record<string, string> = {
        created: appI18n.t('ui.created', 'Created'),
        status_changed: appI18n.t('ui.statusChanged', 'Status Changed'),
        priority_changed: appI18n.t('ui.priorityChanged', 'Priority Changed'),
        due_date_changed: appI18n.t('ui.dueDateChanged', 'Due Date Changed'),
        defer_until_changed: appI18n.t(
            'ui.deferDateChanged',
            'Defer Date Changed'
        ),
        project_changed: appI18n.t('ui.projectChanged', 'Project Changed'),
        name_changed: appI18n.t('ui.nameChanged', 'Name Changed'),
        description_changed: appI18n.t(
            'ui.descriptionChanged',
            'Description Changed'
        ),
        note_changed: appI18n.t('ui.noteChanged', 'Note Changed'),
        completed: appI18n.t('ui.completed', 'Completed'),
        archived: appI18n.t('ui.archived', 'Archived'),
        deleted: appI18n.t('ui.deleted', 'Deleted'),
        restored: appI18n.t('ui.restored', 'Restored'),
        today_changed: appI18n.t('ui.todayFlagChanged', 'Today Flag Changed'),
        tags_changed: appI18n.t('ui.tagsChanged', 'Tags Changed'),
        recurrence_changed: appI18n.t(
            'ui.recurrenceChanged',
            'Recurrence Changed'
        ),
    };

    return labels[eventType] || eventType;
};

/**
 * Get human-readable status value
 */
export const getStatusLabel = (status: number): string => {
    const statusLabels: Record<number, string> = {
        0: appI18n.t('ui.notStarted', 'Not Started'),
        1: appI18n.t('ui.inProgress', 'In Progress'),
        2: appI18n.t('ui.completed', 'Completed'),
        3: appI18n.t('ui.archived', 'Archived'),
        4: appI18n.t('ui.waiting', 'Waiting'),
    };

    return (
        statusLabels[status] ||
        appI18n.t('ui.statusValue', 'Status {{value0}}', { value0: status })
    );
};

/**
 * Get human-readable priority value
 */
export const getPriorityLabel = (priority: number): string => {
    const priorityLabels: Record<number, string> = {
        0: appI18n.t('ui.low', 'Low'),
        1: appI18n.t('ui.medium', 'Medium'),
        2: appI18n.t('ui.high', 'High'),
    };

    return (
        priorityLabels[priority] ||
        appI18n.t('ui.priorityValue', 'Priority {{value0}}', {
            value0: priority,
        })
    );
};
