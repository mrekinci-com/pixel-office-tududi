import { TFunction } from 'i18next';
import { Project } from '../../entities/Project';

export const getDescription = (
    query: URLSearchParams,
    projects: Project[],
    t: TFunction,
    pathname?: string
): string => {
    try {
        // Default descriptions as fallbacks in case translation function fails
        const defaultDescriptions = {
            project: t('ui.projectTasks', 'Project tasks'),
            today: t(
                'ui.tasksDueTodayOrScheduledForImmediateAttention',
                'Tasks due today or scheduled for immediate attention'
            ),
            inbox: t(
                'ui.uncategorizedTasksWithoutProjectOrDueDate',
                'Uncategorized tasks without project or due date'
            ),
            next: t(
                'ui.tasksThatAreActionableInTheNearFuture',
                'Tasks that are actionable in the near future'
            ),
            upcoming: t(
                'ui.tasksScheduledForTheUpcomingWeek',
                'Tasks scheduled for the upcoming week'
            ),
            someday: t(
                'ui.tasksWithoutUrgencyOrSpecificDueDate',
                'Tasks without urgency or specific due date'
            ),
            completed: t('ui.tasksYouVeCompleted', "Tasks you've completed"),
            allTasks: t(
                'ui.allTasksFromDifferentProjectsAndPriorities',
                'All tasks from different projects and priorities'
            ),
        };

        // Check for project_id first
        const projectId = query.get('project_id');
        if (projectId) {
            try {
                const project = projects.find(
                    (p) => p.id?.toString() === projectId
                );
                if (project) {
                    return t('taskViews.project.withName', {
                        projectName: project.name,
                    });
                } else {
                    return t('taskViews.project.noName');
                }
            } catch (e) {
                console.error('Translation error for project description:', e);
                // Fallback with project name if available
                const project = projects.find(
                    (p) => p.id?.toString() === projectId
                );
                return project
                    ? t('ui.tasksForProject', 'Tasks for project: {{value0}}', {
                          value0: project.name,
                      })
                    : defaultDescriptions.project;
            }
        }

        // Then check for type and status parameters
        try {
            // Check pathname-based routes first
            if (pathname === '/upcoming') {
                return t('taskViews.upcoming');
            }

            if (query.get('type') === 'today') {
                return t('taskViews.today');
            }
            if (query.get('type') === 'inbox') {
                return t('taskViews.inbox');
            }
            if (query.get('type') === 'next') {
                return t('taskViews.next');
            }
            if (query.get('type') === 'upcoming') {
                return t('taskViews.upcoming');
            }
            if (query.get('type') === 'someday') {
                return t('taskViews.someday');
            }
            if (query.get('status') === 'done') {
                return t('taskViews.completed');
            }
            return t('taskViews.allTasks');
        } catch (e) {
            console.error('Translation error for task view description:', e);

            // Return appropriate fallback based on type or status
            if (query.get('type') === 'today') return defaultDescriptions.today;
            if (query.get('type') === 'inbox') return defaultDescriptions.inbox;
            if (query.get('type') === 'next') return defaultDescriptions.next;
            if (query.get('type') === 'upcoming')
                return defaultDescriptions.upcoming;
            if (query.get('type') === 'someday')
                return defaultDescriptions.someday;
            if (query.get('status') === 'done')
                return defaultDescriptions.completed;
            return defaultDescriptions.allTasks;
        }
    } catch (error) {
        console.error('Error in getDescription:', error);
        return t('ui.tasksOverview', 'Tasks overview');
    }
};
