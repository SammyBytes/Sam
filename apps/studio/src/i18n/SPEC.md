# i18n

The words of the interface, in Mozilla's Fluent format. `en.ftl` and `es.ftl` hold them, with the same messages; `t(id, values)` reads one in the chosen language (`setLanguage`, remembered on this machine; English by default). What reads it on screen changes with it.

- New texts go here, not in components. Older screens still have theirs inline and move as they are touched.
- It imports nothing from the app; `features` may import it.
- Values are inserted without bidirectional isolation marks: the two languages read left to right.
