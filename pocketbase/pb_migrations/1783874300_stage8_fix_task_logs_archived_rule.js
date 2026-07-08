/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const taskLogs = app.findCollectionByNameOrId('task_logs')

  taskLogs.createRule =
    `@request.auth.id != "" && ` +
    `@request.body.household != "" && ` +
    `@collection.household_members.household ?= @request.body.household && ` +
    `@collection.household_members.user ?= @request.auth.id && ` +
    `@collection.household_members.active = true && ` +
    `@request.body.user = @request.auth.id && ` +
    `@collection.tasks.id ?= @request.body.task && ` +
    `@collection.tasks.household ?= @request.body.household && ` +
    `@collection.tasks.is_active ?= true`

  app.save(taskLogs)
}, (app) => {
  const taskLogs = app.findCollectionByNameOrId('task_logs')

  taskLogs.createRule =
    `@request.auth.id != "" && ` +
    `@request.body.household != "" && ` +
    `@collection.household_members.household ?= @request.body.household && ` +
    `@collection.household_members.user ?= @request.auth.id && ` +
    `@collection.household_members.active = true && ` +
    `@request.body.user = @request.auth.id && ` +
    `@collection.tasks.id ?= @request.body.task && ` +
    `@collection.tasks.household ?= @request.body.household && ` +
    `@collection.tasks.is_active ?= true && ` +
    `@collection.tasks.archived_at = ""`

  app.save(taskLogs)
})
