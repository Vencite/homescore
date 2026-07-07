/// <reference path="../pb_data/types.d.ts" />

// Etap 5 (patch) - Katalog zadań: domknięcie CRUD pomieszczeń i kategorii.
// Zmienia reguły rooms i task_categories z owner-only na member-level
// createRule/updateRule, żeby zalogowany członek gospodarstwa mógł dodać
// pierwsze pomieszczenie i kategorię z poziomu aplikacji. Twarde usuwanie
// zostaje rolą ownera. Edycja globalnych kategorii (household = null) zostaje
// zablokowana.

migrate((app) => {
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

  const rooms = app.findCollectionByNameOrId('rooms')
  rooms.createRule = memberBodyRule()
  rooms.updateRule = `${memberRule()} && ${unchangedBodyRelation('household')}`
  app.save(rooms)

  const taskCategories = app.findCollectionByNameOrId('task_categories')
  taskCategories.createRule = memberBodyRule()
  taskCategories.updateRule = `household != "" && ${memberRule()} && ${unchangedBodyRelation('household')}`
  app.save(taskCategories)
}, (app) => {
  // Rollback: przywróć reguły etapu 4 (owner-only).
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

  const rooms = app.findCollectionByNameOrId('rooms')
  rooms.createRule = ownerBodyRule()
  rooms.updateRule = `${ownerRule()} && ${unchangedBodyRelation('household')}`
  app.save(rooms)

  const taskCategories = app.findCollectionByNameOrId('task_categories')
  taskCategories.createRule = ownerBodyRule()
  taskCategories.updateRule = `household != "" && ${ownerRule()} && ${unchangedBodyRelation('household')}`
  app.save(taskCategories)
})
