export function recommendTasksByTime(tasks, availableMinutes) {
  const budget = Number(availableMinutes)
  const validTasks = Array.isArray(tasks) ? tasks : []
  const fits = []
  const unestimated = []
  const exceeds = []

  validTasks.forEach(task => {
    const minutes = Number(task.mins)
    if (Number.isFinite(minutes) && minutes > 0) {
      if (!Number.isFinite(budget) || minutes <= budget) fits.push(task)
      else exceeds.push(task)
    } else {
      unestimated.push(task)
    }
  })

  return fits.length || unestimated.length ? [...fits, ...unestimated] : exceeds
}
