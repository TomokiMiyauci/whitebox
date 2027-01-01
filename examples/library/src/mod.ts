/* eslint-disable @typescript-eslint/no-unused-vars */

import {
  customElement,
  attr,
  reactive,
  shadowHost,
  style,
} from "@whitebox/core";
import styles from "./style.css" with { type: "css" };

@customElement("my-button")
@shadowHost()
@style(styles)
@attr.define
class MyBytton extends HTMLElement {
  /** The button label. */
  @attr("label")
  @reactive
  accessor label: string | null = null;
}
