/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const findCollection = (name) => {
    try {
      return app.findCollectionByNameOrId(name)
    } catch (_) {
      return null
    }
  }

  const users = findCollection('users') || new Collection({
      type: 'auth',
      name: 'users',
      fields: [
        {
          name: 'name',
          type: 'text',
          max: 120,
          presentable: true,
        },
      ],
    })
  users.listRule = 'id = @request.auth.id'
  users.viewRule = 'id = @request.auth.id'
  users.updateRule = 'id = @request.auth.id'
  users.authRule = ''
  users.passwordAuth = {
    enabled: true,
    identityFields: ['email'],
  }
  app.save(users)

  const households = findCollection('households') || new Collection({
    type: 'base',
    name: 'households',
    fields: [
      {
        name: 'name',
        type: 'text',
        max: 120,
        required: true,
        presentable: true,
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
      'CREATE INDEX idx_households_created_by ON households (created_by)',
    ],
  })
  households.createRule = '@request.auth.id != "" && @request.body.created_by = @request.auth.id'
  app.save(households)

  const householdMembers = findCollection('household_members') || new Collection({
    type: 'base',
    name: 'household_members',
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
        name: 'user',
        type: 'relation',
        collectionId: users.id,
        cascadeDelete: true,
        required: true,
        maxSelect: 1,
      },
      {
        name: 'role',
        type: 'select',
        values: ['owner', 'member'],
        required: true,
        maxSelect: 1,
      },
      {
        name: 'active',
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
      'CREATE UNIQUE INDEX idx_household_members_household_user ON household_members (household, user)',
      'CREATE INDEX idx_household_members_user ON household_members (user)',
      'CREATE INDEX idx_household_members_household ON household_members (household)',
    ],
  })
  householdMembers.createRule = '@request.auth.id != "" && @request.body.user = @request.auth.id && @request.body.role = "owner" && @request.body.active = true && @collection.households.id ?= @request.body.household && @collection.households.created_by ?= @request.auth.id'
  app.save(householdMembers)

  householdMembers.listRule = '@request.auth.id != "" && @collection.household_members:viewer.household ?= household && @collection.household_members:viewer.user ?= @request.auth.id && @collection.household_members:viewer.active = true'
  householdMembers.viewRule = householdMembers.listRule
  app.save(householdMembers)

  households.listRule = '@request.auth.id != "" && @collection.household_members.household ?= id && @collection.household_members.user ?= @request.auth.id && @collection.household_members.active = true'
  households.viewRule = households.listRule
  households.updateRule = '@request.auth.id != "" && @collection.household_members.household ?= id && @collection.household_members.user ?= @request.auth.id && @collection.household_members.role = "owner" && @collection.household_members.active = true'
  app.save(households)
}, (app) => {
  for (const name of ['household_members', 'households', 'users']) {
    try {
      app.delete(app.findCollectionByNameOrId(name))
    } catch (_) {
      // collection already removed
    }
  }
})
