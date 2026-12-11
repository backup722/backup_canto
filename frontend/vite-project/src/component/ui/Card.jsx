import "./primitives.css";
import { createElement } from "react";
export function Card({ as = "div", className = "", ...props }) {
  return createElement(as, { className: `studio-card ${className}`, ...props });
}
