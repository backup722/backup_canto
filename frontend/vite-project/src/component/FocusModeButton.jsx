import { useContext } from "react";
import { FocusModeContext } from "../store/useSessionFocus";
import { Button } from "./ui/Button";

export default function FocusModeButton() {
  const mode = useContext(FocusModeContext);
  if (!mode) return null;

  return <Button className="focus-mode-button" onClick={mode.toggle}>
    {mode.enabled ? "Exit focus mode" : "Enter focus mode"}
  </Button>;
}
