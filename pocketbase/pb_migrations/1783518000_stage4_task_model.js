/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const findCollection = (name) => {
    try {
      return app.findCollectionByNameOrId(name)
    } catch (_) {
      return null
    }
  }

  const households = app.findCollectionByNameOrId('households')
  const users = app.findCollectionByNameOrId('users')

  const memberRule = (field = 'household') => (
    `@request.auth.id != "" && ` +
    `@collection.household_members.household ?= ${field} && ` +
    `@collection.household_members.user ?= @request.auth.id && ` +
    `@collection.household_members.active = true`
  )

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

  const memberBodyRule = (field = 'household') => (
    `@request.auth.id != "" && ` +
    `@request.body.${field} != "" && ` +
    `@collection.household_members.household ?= @request.body.${field} && ` +
    `@collection.household_members.user ?= @request.auth.id && ` +
    `@collection.household_members.active = true`
  )

  const unchangedBodyRelation = (field) => `(@request.body.${field} = "" || @request.body.${field} = ${field})`

  const rooms = findCollection('rooms') || new Collection({
    type: 'base',
    name: 'rooms',
    fields: [
      {
        name: 'household',
        type: 'relation',
        collectionId: households.id,
        cascadeDelete: true,
        required: true,
        maxSelect: 1,
      },
      {
        name: 'name',
        type: 'text',
        required: true,
        max: 120,
        presentable: true,
      },
      {
        name: 'icon',
        type: 'text',
        max: 64,
      },
      {
        name: 'sort_order',
        type: 'number',
        required: true,
        onlyInt: true,
        min: 0,
      },
      {
        name: 'is_active',
        type: 'bool',
      },
      {
        name: 'created',
        type: 'autodate',
        onCreate: true,
      },
      {
        name: 'updated',
        type: 'autodate',
        onCreate: true,
        onUpdate: true,
      },
    ],
    indexes: [
      'CREATE INDEX idx_rooms_household ON rooms (household)',
      'CREATE INDEX idx_rooms_household_sort ON rooms (household, sort_order)',
    ],
  })
  rooms.listRule = memberRule()
  rooms.viewRule = rooms.listRule
  rooms.createRule = ownerBodyRule()
  rooms.updateRule = `${ownerRule()} && ${unchangedBodyRelation('household')}`
  rooms.deleteRule = ownerRule()
  app.save(rooms)

  const taskCategories = findCollection('task_categories') || new Collection({
    type: 'base',
    name: 'task_categories',
    fields: [
      {
        name: 'household',
        type: 'relation',
        collectionId: households.id,
        cascadeDelete: true,
        maxSelect: 1,
      },
      {
        name: 'name',
        type: 'text',
        required: true,
        max: 120,
        presentable: true,
      },
      {
        name: 'kind',
        type: 'select',
        values: ['cleaning', 'cooking', 'pets', 'other'],
        required: true,
        maxSelect: 1,
      },
      {
        name: 'sort_order',
        type: 'number',
        required: true,
        onlyInt: true,
        min: 0,
      },
      {
        name: 'is_active',
        type: 'bool',
      },
      {
        name: 'created',
        type: 'autodate',
        onCreate: true,
      },
      {
        name: 'updated',
        type: 'autodate',
        onCreate: true,
        onUpdate: true,
      },
    ],
    indexes: [
      'CREATE INDEX idx_task_categories_household ON task_categories (household)',
      'CREATE INDEX idx_task_categories_kind ON task_categories (kind)',
    ],
  })
  taskCategories.listRule = `@request.auth.id != "" && (household = "" || (${memberRule()}))`
  taskCategories.viewRule = taskCategories.listRule
  taskCategories.createRule = ownerBodyRule()
  taskCategories.updateRule = `household != "" && ${ownerRule()} && ${unchangedBodyRelation('household')}`
  taskCategories.deleteRule = `household != "" && ${ownerRule()}`
  app.save(taskCategories)

  const tasks = findCollection('tasks') || new Collection({
    type: 'base',
    name: 'tasks',
    fields: [
      {
        name: 'household',
        type: 'relation',
        collectionId: households.id,
        cascadeDelete: true,
        required: true,
        maxSelect: 1,
      },
      {
        name: 'room',
        type: 'relation',
        collectionId: rooms.id,
        cascadeDelete: false,
        required: true,
        maxSelect: 1,
      },
      {
        name: 'category',
        type: 'relation',
        collectionId: taskCategories.id,
        cascadeDelete: false,
        required: true,
        maxSelect: 1,
      },
      {
        name: 'name',
        type: 'text',
        required: true,
        max: 160,
        presentable: true,
      },
      {
        name: 'description',
        type: 'text',
        max: 2000,
      },
      {
        name: 'points',
        type: 'number',
        required: true,
        onlyInt: true,
        min: 0,
      },
      {
        name: 'task_type',
        type: 'select',
        values: ['quick', 'normal', 'big', 'seasonal'],
        required: true,
        maxSelect: 1,
      },
      {
        name: 'interval_days',
        type: 'number',
        required: true,
        onlyInt: true,
        min: 1,
      },
      {
        name: 'counts_toward_weekly_goal',
        type: 'bool',
      },
      {
        name: 'priority',
        type: 'number',
        onlyInt: true,
        min: 0,
      },
      {
        name: 'is_active',
        type: 'bool',
      },
      {
        name: 'archived_at',
        type: 'date',
      },
      {
        name: 'created_by',
        type: 'relation',
        collectionId: users.id,
        cascadeDelete: false,
        required: true,
        maxSelect: 1,
      },
      {
        name: 'created',
        type: 'autodate',
        onCreate: true,
      },
      {
        name: 'updated',
        type: 'autodate',
        onCreate: true,
        onUpdate: true,
      },
    ],
    indexes: [
      'CREATE INDEX idx_tasks_household ON tasks (household)',
      'CREATE INDEX idx_tasks_room ON tasks (room)',
      'CREATE INDEX idx_tasks_category ON tasks (category)',
      'CREATE INDEX idx_tasks_household_active ON tasks (household, is_active)',
    ],
  })
  tasks.listRule = memberRule()
  tasks.viewRule = tasks.listRule
  tasks.createRule = `${ownerBodyRule()} && @request.body.created_by = @request.auth.id && @collection.rooms.id ?= @request.body.room && @collection.rooms.household ?= @request.body.household && @collection.task_categories.id ?= @request.body.category && (@collection.task_categories.household ?= @request.body.household || @collection.task_categories.household = "")`
  tasks.updateRule = `${ownerRule()} && ${unchangedBodyRelation('household')}`
  app.save(tasks)

  const taskLogs = findCollection('task_logs') || new Collection({
    type: 'base',
    name: 'task_logs',
    fields: [
      {
        name: 'household',
        type: 'relation',
        collectionId: households.id,
        cascadeDelete: true,
        required: true,
        maxSelect: 1,
      },
      {
        name: 'task',
        type: 'relation',
        collectionId: tasks.id,
        cascadeDelete: false,
        required: true,
        maxSelect: 1,
      },
      {
        name: 'user',
        type: 'relation',
        collectionId: users.id,
        cascadeDelete: false,
        required: true,
        maxSelect: 1,
      },
      {
        name: 'completed_at',
        type: 'date',
        required: true,
      },
      {
        name: 'points_snapshot',
        type: 'number',
        required: true,
        onlyInt: true,
        min: 0,
      },
      {
        name: 'task_name_snapshot',
        type: 'text',
        required: true,
        max: 160,
      },
      {
        name: 'note',
        type: 'text',
        max: 1000,
      },
      {
        name: 'created',
        type: 'autodate',
        onCreate: true,
      },
      {
        name: 'updated',
        type: 'autodate',
        onCreate: true,
        onUpdate: true,
      },
    ],
    indexes: [
      'CREATE INDEX idx_task_logs_household_completed_at ON task_logs (household, completed_at)',
      'CREATE INDEX idx_task_logs_task ON task_logs (task)',
      'CREATE INDEX idx_task_logs_user ON task_logs (user)',
    ],
  })
  taskLogs.listRule = memberRule()
  taskLogs.viewRule = taskLogs.listRule
  taskLogs.createRule = `${memberBodyRule()} && @request.body.user = @request.auth.id && @collection.tasks.id ?= @request.body.task && @collection.tasks.household ?= @request.body.household`
  app.save(taskLogs)

  const weeklyGoals = findCollection('weekly_goals') || new Collection({
    type: 'base',
    name: 'weekly_goals',
    fields: [
      {
        name: 'household',
        type: 'relation',
        collectionId: households.id,
        cascadeDelete: true,
        required: true,
        maxSelect: 1,
      },
      {
        name: 'week_start',
        type: 'date',
        required: true,
      },
      {
        name: 'target_points',
        type: 'number',
        required: true,
        onlyInt: true,
        min: 0,
      },
      {
        name: 'include_categories',
        type: 'relation',
        collectionId: taskCategories.id,
        cascadeDelete: false,
        maxSelect: 20,
      },
      {
        name: 'created',
        type: 'autodate',
        onCreate: true,
      },
      {
        name: 'updated',
        type: 'autodate',
        onCreate: true,
        onUpdate: true,
      },
    ],
    indexes: [
      'CREATE UNIQUE INDEX idx_weekly_goals_household_week_start ON weekly_goals (household, week_start)',
      'CREATE INDEX idx_weekly_goals_household ON weekly_goals (household)',
    ],
  })
  weeklyGoals.listRule = memberRule()
  weeklyGoals.viewRule = weeklyGoals.listRule
  weeklyGoals.createRule = ownerBodyRule()
  weeklyGoals.updateRule = `${ownerRule()} && ${unchangedBodyRelation('household')}`
  weeklyGoals.deleteRule = ownerRule()
  app.save(weeklyGoals)
}, (app) => {
  for (const name of ['weekly_goals', 'task_logs', 'tasks', 'task_categories', 'rooms']) {
    try {
      app.delete(app.findCollectionByNameOrId(name))
    } catch (_) {
      // collection already removed
    }
  }
})
