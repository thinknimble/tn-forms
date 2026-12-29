---
'@thinknimble/tn-forms': patch
---

`form.replicate()` now keeps the form level validators that were added to the instance with `addFormLevelValidator`, when they are instances of the validators that ship with the library (`MustMatchValidator`, `DynamicMinDateValidator`). Before, only the validators declared on the class were carried over.

The replicated form gets its own instance, which is bound to the replicated form, so the instance the original form validates with keeps pointing at the original form. The instance is matched on its exact class: a validator that inherits from one of those two classes is not copied, because a subclass can hold state (an ECMAScript private field, a closure, an own property holding an object or a function) that cannot be seen from the outside, and copying it would either share that state with the original form or leave the replicated field permanently invalid. An instance of one of those two classes that was decorated with such an own property is left out for the same reason.

Everything else is unchanged: field level validators added with `addValidator`, the validators added to the groups of a `FormArray`, and any custom validator class or object are still left out of the replicated form, exactly as before.

Custom validators are deliberately not covered. There is no way to copy an arbitrary user defined validator safely, and [the maintainer asked in #6](https://github.com/thinknimble/tn-forms/issues/6) what should happen when the validators added to an instance are copied over - that decision is left to the maintainers.
