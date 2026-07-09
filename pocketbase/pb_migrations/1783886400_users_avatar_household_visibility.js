/// <reference path="../pb_data/types.d.ts" />

const avatarFieldId = 'useravatarfld01'

migrate((app) => {
  const users = app.findCollectionByNameOrId('users')

  if (!users.fields.find((field) => field.name === 'avatar')) {
    users.fields.add(new FileField({
      id: avatarFieldId,
      name: 'avatar',
      maxSelect: 1,
      maxSize: 5 * 1024 * 1024,
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
      thumbs: ['80x80f', '160x160f'],
    }))
  }

  const householdUserRule =
    'id = @request.auth.id || (' +
    '@request.auth.id != "" && ' +
    '@collection.household_members:target.user ?= id && ' +
    '@collection.household_members:target.active = true && ' +
    '@collection.household_members:viewer.household ?= @collection.household_members:target.household && ' +
    '@collection.household_members:viewer.user ?= @request.auth.id && ' +
    '@collection.household_members:viewer.active = true' +
    ')'

  users.listRule = householdUserRule
  users.viewRule = householdUserRule
  users.updateRule = 'id = @request.auth.id'

  app.save(users)
}, (app) => {
  const users = app.findCollectionByNameOrId('users')
  const avatarField = users.fields.getByName('avatar')

  if (avatarField && avatarField.getId() === avatarFieldId) {
    users.fields.remove(avatarField)
  }

  users.listRule = 'id = @request.auth.id'
  users.viewRule = 'id = @request.auth.id'
  users.updateRule = 'id = @request.auth.id'
  app.save(users)
})
