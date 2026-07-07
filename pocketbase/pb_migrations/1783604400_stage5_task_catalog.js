/// <reference path="../pb_data/types.d.ts" />

// Etap 5 - Katalog zadań.
// Zmienia reguły tasks z owner-only na member-level CRUD (Etap 5 wymaga,
// żeby każdy członek gospodarstwa mógł tworzyć/edytować/archiwizować zadania).
// Rozluźnia też tasks.points.onlyInt, żeby dopuścić ułamkowe punkty (0.25, 0.5).

migrate((app) => {
  const tasks = app.findCollectionByNameOrId('tasks')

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

  const unchangedBodyRelation = (field) => `(@request.body.${field} = "" || @request.body.${field} = ${field})`

  const pointsField = tasks.fields.find((field) => field.name === 'points')
  if (pointsField && pointsField.onlyInt !== false) {
    pointsField.onlyInt = false
  }

  tasks.createRule = `${memberBodyRule()} && @request.body.created_by = @request.auth.id && @collection.rooms.id ?= @request.body.room && @collection.rooms.household ?= @request.body.household && @collection.task_categories.id ?= @request.body.category && (@collection.task_categories.household ?= @request.body.household || @collection.task_categories.household = "")`

  tasks.updateRule = `${memberRule()} && ${unchangedBodyRelation('household')}`

  app.save(tasks)
}, (app) => {
  // Rollback: przywróć reguły etapu 4 (owner-only) i onlyInt=true.
  const tasks = app.findCollectionByNameOrId('tasks')

  const ownerRule = (field = 'household') => (
    `@request.auth.id != "" && ` +
    `@collection.household_members.household ?= ${field} && ` +
    `@collection.household_members.user ?= @request.auth.id && ` +
    `@collection.household_members.role = "owner" && ` +
    `@collection.household_members.active = true`
  )

  const ownerBodyRule = (field = 'household') => (
    `@request.auth.id != "" && ` +
    `@request.body.${field} != "" && ` +
    `@collection.household_members.household ?= @request.body.${field} && ` +
    `@collection.household_members.user ?= @request.auth.id && ` +
    `@collection.household_members.role = "owner" && ` +
    `@collection.household_members.active = true`
  )

  const unchangedBodyRelation = (field) => `(@request.body.${field} = "" || @request.body.${field} = ${field})`

  const pointsField = tasks.fields.find((field) => field.name === 'points')
  if (pointsField) {
    pointsField.onlyInt = true
  }

  tasks.createRule = `${ownerBodyRule()} && @request.body.created_by = @request.auth.id && @collection.rooms.id ?= @request.body.room && @collection.rooms.household ?= @request.body.household && @collection.task_categories.id ?= @request.body.category && (@collection.task_categories.household ?= @request.body.household || @collection.task_categories.household = "")`
  tasks.updateRule = `${ownerRule()} && ${unchangedBodyRelation('household')}`

  app.save(tasks)
})
