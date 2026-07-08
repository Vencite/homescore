/// <reference path="../pb_data/types.d.ts" />

// Etap 9 - kadencja zadań: interval | on_demand.
//
// Dodaje tasks.cadence_type (select interval|on_demand, required, default
// 'interval' via backfill) i rozluźnia tasks.interval_days z required=true
// na false (on_demand nie ma stałego interwału; min 1 zachowane gdy podane).
//
// Uwaga implementacyjna (zgodna z stage5c): bezpośrednia mutacja
// field.required rzuca "Cannot convert undefined or null to object" w
// JS-proxy PocketBase, więc rekonstruujemy pole przez
// collection.fields.addMarshaledJSON z zachowaniem id istniejącego pola.

migrate((app) => {
  const tasks = app.findCollectionByNameOrId('tasks')

  // 1. Dodaj cadence_type jeśli nie istnieje (nowe pole, bez id).
  if (!tasks.fields.getByName('cadence_type')) {
    tasks.fields.addMarshaledJSON(JSON.stringify({
      type: 'select',
      name: 'cadence_type',
      id: '', // nowe pole
      system: false,
      hidden: false,
      presentable: true,
      help: '',
      required: true,
      maxSelect: 1,
      values: ['interval', 'on_demand'],
    }))
  }

  // 2. Rozluźnij interval_days: required true -> false (min 1 zachowane).
  const intervalCurrent = tasks.fields.getByName('interval_days')
  if (intervalCurrent) {
    tasks.fields.addMarshaledJSON(JSON.stringify({
      type: 'number',
      name: 'interval_days',
      id: intervalCurrent.getId(),
      system: false,
      hidden: false,
      presentable: false,
      help: '',
      min: 1,
      max: null,
      onlyInt: true,
      required: false,
    }))
  }

  app.save(tasks)

  // 3. Backfill istniejących wierszy na cadence_type='interval'.
  //    Filtr wybiera rekordy bez ustawionej wartości (null lub puste).
  let records = []
  try {
    records = app.dao.findRecordsByFilter(
      'tasks',
      "cadence_type = null || cadence_type = ''",
      '',
      0,
      0
    )
  } catch (e) {
    // Brak rekordów lub niedostępny filtr — nic do backfillu.
    records = []
  }
  for (const r of records) {
    r.set('cadence_type', 'interval')
    app.dao.saveRecord(r)
  }
}, (app) => {
  // Rollback: usuń cadence_type, przywróć interval_days required=true.
  const tasks = app.findCollectionByNameOrId('tasks')

  const cadenceField = tasks.fields.getByName('cadence_type')
  if (cadenceField) {
    tasks.fields.remove(cadenceField)
  }

  const intervalCurrent = tasks.fields.getByName('interval_days')
  if (intervalCurrent) {
    tasks.fields.addMarshaledJSON(JSON.stringify({
      type: 'number',
      name: 'interval_days',
      id: intervalCurrent.getId(),
      system: false,
      hidden: false,
      presentable: false,
      help: '',
      min: 1,
      max: null,
      onlyInt: true,
      required: true,
    }))
  }

  app.save(tasks)
})
