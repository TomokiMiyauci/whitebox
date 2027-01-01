# Reactivity

Signals are independent of the DOM, Web Components, and rendering frameworks. They can be used in any JavaScript environment.

## Standalone usage

Create state with `Signal.State` and derive values with `Signal.Computed`.

```ts
import Signal from "signal-polyfill";

const theme = new Signal.State<"light" | "dark">("light");
const isDark = new Signal.Computed(() => theme.get() === "dark");

theme.set("dark");

console.log(isDark.get()); // true
```

## Using Signals with components

Signals can also be used within Whitebox components to drive reactive UI updates.

```tsx
import { customElement } from "@whitebox/core";
import Signal from "signal-polyfill";
import { view } from "@whitebox/html-jsx";

const theme = new Signal.State<"light" | "dark">("light");

@customElement("theme-switch")
@view(() => (
  <button
    $onclick={() => theme.set(theme.get() === "light" ? "dark" : "light")}
  >
    Theme: {theme.get()}
  </button>
))
class ThemeSwitch extends HTMLElement {}
```

When the theme changes, the view updates automatically.
