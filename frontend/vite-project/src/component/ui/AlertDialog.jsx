import "./primitives.css";
import * as Primitive from "@radix-ui/react-alert-dialog";
export function AlertDialog(props) { return <Primitive.Root {...props} />; }
export function AlertDialogContent({ className = "", children, returnFocusRef, ...props }) {
  const restoreFocus = returnFocusRef && ((event) => {
    event.preventDefault();
    const target = returnFocusRef.current;
    (target?.isConnected ? target : document.getElementById("main-content"))?.focus();
  });
  return <Primitive.Portal><Primitive.Overlay className="studio-alert-overlay" />
    <Primitive.Content className={`studio-alert-content ${className}`} onCloseAutoFocus={restoreFocus} {...props}>{children}</Primitive.Content>
  </Primitive.Portal>;
}
export function AlertDialogTitle(props) { return <Primitive.Title className="studio-alert-title" {...props} />; }
export function AlertDialogDescription(props) { return <Primitive.Description className="studio-alert-description" {...props} />; }
export function AlertDialogCancel(props) { return <Primitive.Cancel {...props} />; }
export function AlertDialogAction(props) { return <Primitive.Action {...props} />; }
