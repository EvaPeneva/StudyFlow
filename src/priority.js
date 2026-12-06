// StudyFlow - weighted score from PROJECT_PLAN, version 1.
export function dayDifference(due, today) {
  return Math.round((Date.parse(due + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
}
export function priorityScore(task, today) {
  if (task.completed) return {score:0, urgency:0, durationBonus:0, importance:0};
  const days = dayDifference(task.dueDate, today);
  const importance = 3 * ({low:1, medium:2, high:3}[task.priority] || 2);
  const urgency = days < 0 ? 6 : days === 0 ? 5 : days <= 2 ? 4 : days <= 7 ? 2 : 0;
  const durationBonus = task.estimatedMinutes <= 30 ? 2 : task.estimatedMinutes <= 60 ? 1 : 0;
  return {score:importance + urgency + durationBonus, importance, urgency, durationBonus};
}
export function smartOrder(tasks, today) {
  return [...tasks].sort((a,b) => Number(a.completed)-Number(b.completed) || priorityScore(b,today).score-priorityScore(a,today).score || a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title));
}
