# whitebox

[![JSR](https://jsr.io/badges/@whitebox/core)](https://jsr.io/@whitebox/core)
[![JSR Score](https://jsr.io/badges/@whitebox/core/score)](https://jsr.io/@whitebox/core/score)
[![CodeQL](https://github.com/TomokiMiyauci/whitebox/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/TomokiMiyauci/whitebox/actions/workflows/github-code-scanning/codeql)

Declarative Web Components toolkit.

## Features

- Renderer agnostic — Decoupled from rendering, enabling integration with any renderer.
- Declarative — Define components using decorators, expressing component structure and behavior declaratively.
- Reactive — Automatically track dependencies and execute effects in response to changes.
- Signals-based — Built on the [TC39 proposal signals](https://github.com/tc39/proposal-signals), providing a proposal-based reactive API for standalone and component-based state management.

## Install

Install the core package:

```bash
npm add signal-polyfill
npx jsr add @whitebox/core
```

Choose a renderer(optional):

### HTML JSX(recommended)

```bash
npx jsr add @whitebox/html-jsx
```

### React

```bash
npx jsr add @whitebox/react
```

## Usage

The following example defines a custom button with a reactive counter, a `label` attribute, and an effect that logs the counter value whenever it changes.

```tsx
import { customElement, attr, reactive, effect, style } from "@whitebox/core";
import { view } from "@whitebox/html-jsx";
import css from "./style.css" with { type: "css" };

@customElement("my-button")
@view(({ count, handleClick, label }) => (
  <button aria-label={label} $onclick={handleClick}>
    {count}
  </button>
))
@style(css)
@effect(function () {
  this.log();
})
@attr.define
class MyButton extends HTMLElement {
  @reactive
  accessor count = 0;

  handleClick = (): void => {
    this.count++;
  };

  log(): void {
    console.log(this.count);
  }

  @attr("label")
  @reactive
  accessor label: string | null = null;
}
```

- `@customElement` registers the class as a custom element.
- `@view` declares its rendered UI using the selected renderer.
- `@style` applies a `CSSStyleSheet` to the shadow root when available, or to the document otherwise.
- `@effect` runs a side effect that tracks and logs changes to count.
- `@reactive` makes a property reactive, allowing changes to trigger dependent effects and view updates.
- `@attr` exposes `label` as a custom element attribute.

## Documentation

- [Attribute](./docs/attr.md)
- [Reactivity](./docs/reactivity.md)

## License

[MIT](LICENSE)
