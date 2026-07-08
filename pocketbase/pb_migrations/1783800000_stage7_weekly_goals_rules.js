/// <reference path="../pb_data/types.d.ts" />

// Etap 7 - Tydzień i punktacja.
// Rozluźnia reguły weekly_goals z owner-only na member-level
// createRule/updateRule, żeby każdy członek gospodarstwa mógł ustawić
// i zmienić cel tygodniowy ze swojej sesji. Zmienia target_points.onlyInt
// na false, dopuszczając ułamkowe cele (spójne z ułamkowymi punktami
// zapisanymi w task_logs.points_snapshot od etapu 6). Twarde usuwanie
// zostaje rolą ownera. Pola, indeksy i nazwa kolekcji nie ulegają zmianie.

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

  const weeklyGoals = app.findCollectionByNameOrId('weekly_goals')

  const targetPointsField = weeklyGoals.fields.find((field) => field.name === 'target_points')
  if (targetPointsField && targetPointsField.onlyInt !== false) {
    targetPointsField.onlyInt = false
  }

  weeklyGoals.createRule = memberBodyRule()
  weeklyGoals.updateRule = `${memberRule()} && ${unchangedBodyRelation('household')}`

  app.save(weeklyGoals)
}, (app) => {
  // Rollback: reguły etapu 4 (owner-only) + onlyInt=true.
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

  const weeklyGoals = app.findCollectionByNameOrId('weekly_goals')

  const targetPointsField = weeklyGoals.fields.find((field) => field.name === 'target_points')
  if (targetPointsField) {
    targetPointsField.onlyInt = true
  }

  weeklyGoals.createRule = ownerBodyRule()
  weeklyGoals.updateRule = `${ownerRule()} && ${unchangedBodyRelation('household')}`

  app.save(weeklyGoals)
})
