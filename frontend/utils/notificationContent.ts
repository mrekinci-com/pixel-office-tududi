import { TFunction } from 'i18next';

interface NotificationContent {
    type?: string;
    title: string;
    message: string;
    created_at: string;
    data?: {
        taskName?: string;
        projectName?: string;
        dueDate?: string;
        reason?: string;
    };
}

/** Mirror the generators at creation time, including their elapsed-day rounding. */
export function localizeNotification(
    notification: NotificationContent,
    t: TFunction
) {
    const { type, data } = notification;
    const fallback = {
        title: notification.title,
        message: notification.message,
    };
    if (type === 'task_due_soon' && data?.reason === 'defer_until_reached') {
        if (typeof data.taskName !== 'string' || !data.taskName)
            return fallback;
        return {
            title: t('notifications.content.task.activeTitle'),
            message: t('notifications.content.task.active', {
                name: data.taskName,
            }),
        };
    }
    const match = /^(task|project)_(overdue|due_soon)$/.exec(type || '');
    if (!match || !data || data.reason) return fallback;
    const entity = match[1];
    const name = entity === 'task' ? data.taskName : data.projectName;
    const due = data.dueDate ? new Date(data.dueDate).getTime() : NaN;
    const created = new Date(notification.created_at).getTime();
    if (
        typeof name !== 'string' ||
        !name ||
        !Number.isFinite(due) ||
        !Number.isFinite(created)
    )
        return fallback;
    const overdue = match[2] === 'overdue';
    let variant: string;
    let count: number;
    if (overdue) {
        count = Math.floor((created - due) / 86400000);
        if (count < 0) return fallback;
        variant =
            count === 0
                ? 'overdueToday'
                : count === 1
                  ? 'overdueYesterday'
                  : 'overdueDays';
    } else {
        count = Math.floor((due - created) / 3600000);
        if (count < 0) return fallback;
        variant =
            count < 1
                ? 'dueLessThanHour'
                : count < 24
                  ? 'dueHours'
                  : 'dueTomorrow';
    }
    return {
        title: t(
            `notifications.content.${entity}.${overdue ? 'overdueTitle' : 'dueTitle'}`
        ),
        message: t(`notifications.content.${entity}.${variant}`, {
            name,
            count,
        }),
    };
}
