# i18n

The words of the interface, in Mozilla's Fluent format. `en.ftl` holds them; `t(id, values)` reads one.

- New texts go here, not in components. Older screens still have theirs inline and move as they are touched.
- It imports nothing from the app; `features` may import it.
- Values are inserted without bidirectional isolation marks: there is only English for now.
