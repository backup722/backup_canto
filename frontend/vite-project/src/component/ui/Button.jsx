import "./primitives.css";
export function Button({ variant = "outline", className = "", type = "button", ...props }) {
  return <button type={type} className={`studio-button studio-button-${variant} ${className}`} {...props} />;
}
