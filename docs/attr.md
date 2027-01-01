# Attribute

## Overview

`@attr` is a decorator that links an HTML attribute to a JavaScript property, keeps them synchronized, and declares the attributes an element exposes.

HTML attributes are the interface for controlling an element from HTML, and JavaScript properties are the interface for controlling it from JavaScript. `@attr` connects the two and lets you declare the attribute name, the corresponding type, and the conversion rules in one place.

The declared information is also reflected in the Custom Elements Manifest (CEM). Whitebox's CEM generation publishes the type of the corresponding property as the attribute's type. Tools that consume the CEM can use this type information for completion and static checks.

## Basic Usage

Apply `@attr` to an accessor and `@attr.define` to the class.

```ts
@attr.define
class MyButton extends HTMLElement {
  @attr("label")
  accessor label: string | null = null;
}
```

The first argument of `@attr` is the attribute name, written in lowercase.

## Synchronization

Synchronization is based on the value mapping defined by a [converter](#converter). It works correctly as long as the correspondence between the property and the attribute is maintained.

### Attribute to Property

When an attribute is changed, for example with `setAttribute`, the change is applied to the property.

```ts
element.setAttribute("label", "Submit");
console.log(element.label); // "Submit"

element.removeAttribute("label");
console.log(element.label); // null
```

### Property to Attribute

Assigning to a property is reflected to the attribute.

```ts
element.label = "Cancel";
console.log(element.getAttribute("label")); // "Cancel"

element.label = null;
console.log(element.hasAttribute("label")); // false
```

## Absent Value

The initial value of an accessor specifies **the value used when the attribute is absent**.

This value is determined by the converter. An error is thrown if the initial value does not match the result of `toProperty(null)`. You cannot specify an arbitrary default here. If you need a different default, express it with a getter and setter.

## Converter

```ts
export interface Converter<T> {
  /** null means the attribute is absent */
  toProperty(value: string | null): T;
  /** Returning null removes the attribute */
  toAttribute(value: T): string | null;
}
```

### Built-in Converters

Built-in converters are provided by `@whitebox/core/converter`.

| Converter                           | Property type    | Value when absent | Conversion                                         |
| ----------------------------------- | ---------------- | ----------------- | -------------------------------------------------- |
| `nullableStringConverter` (default) | `string \| null` | `null`            | Uses the string as is                              |
| `booleanConverter`                  | `boolean`        | `false`           | `true` if the attribute is present, even `"false"` |
| `nullableNumberConverter`           | `number \| null` | `null`            | Non-numeric strings become `NaN`                   |

```ts
import {
  booleanConverter,
  nullableNumberConverter,
} from "@whitebox/core/converter";

@attr.define
class MyButton extends HTMLElement {
  @attr("label")
  accessor label: string | null = null;

  @attr("count", nullableNumberConverter)
  accessor count: number | null = null;

  @attr("disabled", booleanConverter)
  accessor disabled = false;
}
```

## Reactivity

`@attr` is for synchronization and does not provide reactivity. If you need to track changes, combine it with `@reactive`.

```ts
@attr.define
class MyButton extends HTMLElement {
  @attr("label")
  @reactive
  accessor label: string | null = null;
}
```

## Constraints

- `@attr` is applied to accessors.
- The target class must extend `HTMLElement`.
- A class that uses `@attr` requires `@attr.define`.
- `@attr.define` cannot be applied to a class that has no `@attr`.
- You cannot assign to an `@attr` property inside the `constructor`, because the custom elements specification forbids changing attributes while an element is being constructed.

## FAQ

### Why do I need to specify a value for the accessor?

So that readers of the code can tell the value and type used when the attribute is absent. The Converter determines the value, and the value you specify is used to check that the two match.

### Why is `@attr.define` needed?

Observing attributes requires the class to have `observedAttributes` and `attributeChangedCallback`. An accessor decorator alone cannot extend the class, so the class decorator `@attr.define` takes care of this.
