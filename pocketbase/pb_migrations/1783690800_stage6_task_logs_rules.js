/// <reference path="../pb_data/types.d.ts" />

// Etap 6 - Historia wykonań.
// Rozluźnia task_logs.points_snapshot.onlyInt (ułamkowe punkty 0.25/0.5).
// Zaostrza createRule: zadanie musi być aktywne i niezarchiwizowane.
// Dodaje deleteRule: członek gospodarstwa może usunąć tylko własny wpis.

migrate((app) => {
  const taskLogs = app.findCollectionByNameOrId('task_logs')

  const memberRule = (field = 'household') => (
    `@request.auth.id != "" && ` +
    `@collection.household_members.household ?= ${field} && ` +
    `@collection.household_members.user ?= @request.auth.id && ` +
    `@collection.household_members.active = true`
  )

  const memberBodyRule = (field = 'household') => (
    `@request.auth.id != "" && ` +
    `@request.body.${field} != "" && ` +
    `@collection.household_members.household ?= @request.body.${field} && ` +
    `@collection.household_members.user ?= @request.auth.id && ` +
    `@collection.household_members.active = true`
  )

  const pointsSnapshotField = taskLogs.fields.find((field) => field.name === 'points_snapshot')
  if (pointsSnapshotField && pointsSnapshotField.onlyInt !== false) {
    pointsSnapshotField.onlyInt = false
  }

  taskLogs.createRule =
    `${memberBodyRule()} && ` +
    `@request.body.user = @request.auth.id && ` +
    `@collection.tasks.id ?= @request.body.task && ` +
    `@collection.tasks.household ?= @request.body.household && ` +
    `@collection.tasks.is_active = true && ` +
    `@collection.tasks.archived_at = ""`

  taskLogs.deleteRule = `${memberRule()} && user = @request.auth.id`

  app.save(taskLogs)
}, (app) => {
  // Rollback: onlyInt=true, createRule bez sprawdzeń active/archived, brak deleteRule.
  const taskLogs = app.findCollectionByNameOrId('task_logs')

  const memberBodyRule = (field = 'household') => (
    `@request.auth.id != "" && ` +
    `@request.body.${field} != "" && ` +
    `@collection.household_members.household ?= @request.body.${field} && ` +
    `@collection.household_members.user ?= @request.auth.id && ` +
    `@collection.household_members.active = true`
  )

  const pointsSnapshotField = taskLogs.fields.find((field) => field.name === 'points_snapshot')
  if (pointsSnapshotField) {
    pointsSnapshotField.onlyInt = true
  }

  taskLogs.createRule =
    `${memberBodyRule()} && ` +
    `@request.body.user = @request.auth.id && ` +
    `@collection.tasks.id ?= @request.body.task && ` +
    `@collection.tasks.household ?= @request.body.household`

  taskLogs.deleteRule = null

  app.save(taskLogs)
})
