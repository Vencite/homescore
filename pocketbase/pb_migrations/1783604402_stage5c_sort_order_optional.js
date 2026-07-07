/// <reference path="../pb_data/types.d.ts" />

// Etap 5 (patch 2) - sort_order opcjonalne w rooms i task_categories.
//
// W etapie 4 sort_order był zadeklarowany jako number required = true.
// PocketBase traktuje "required" dla pola number jako "wartość niezerowa"
// (patrz pb_data/types.d.ts: "Required will require the field value to be non-zero"),
// więc tworzenie room/category z domyślnym sort_order = 0 kończyło się
// błędem 400 validation_required. Frontend wysyła sort_order = 0 jako
// naturalną wartość domyślną, więc zdejmujemy required.
//
// Uwaga implementacyjna: bezpośrednia mutacja field.required = false rzuca
// "Cannot convert undefined or null to object" w JS-proxy PocketBase.
// Dlatego rekonstruujemy pole przez FieldsList.addMarshaledJSON (replace po id/nazwie).

migrate((app) => {
  const relax = (collectionName) => {
    const collection = app.findCollectionByNameOrId(collectionName)
    const current = collection.fields.getByName('sort_order')
    collection.fields.addMarshaledJSON(JSON.stringify({
      type: 'number',
      name: 'sort_order',
      id: current.getId(),
      system: false,
      hidden: false,
      presentable: false,
      help: '',
      min: 0,
      max: null,
      onlyInt: true,
      required: false,
    }))
    app.save(collection)
  }

  relax('rooms')
  relax('task_categories')
}, (app) => {
  // Rollback: przywróć required = true (zgodne z etapem 4).
  const restore = (collectionName) => {
    const collection = app.findCollectionByNameOrId(collectionName)
    const current = collection.fields.getByName('sort_order')
    collection.fields.addMarshaledJSON(JSON.stringify({
      type: 'number',
      name: 'sort_order',
      id: current.getId(),
      system: false,
      hidden: false,
      presentable: false,
      help: '',
      min: 0,
      max: null,
      onlyInt: true,
      required: true,
    }))
    app.save(collection)
  }

  restore('rooms')
  restore('task_categories')
})
