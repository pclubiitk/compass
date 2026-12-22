import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";

export default function Overlay({ children, clearOverlay }: { children?: ReactNode; clearOverlay: () => void }) {
  return (
    <Dialog.Root open={children !== "" && children != null} onOpenChange={(open) => { if (!open) clearOverlay(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          aria-describedby={undefined}
          className="students-app fixed inset-0 z-50 overflow-y-auto scroll-smooth outline-none"
          onClick={clearOverlay}
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <Dialog.Title className="sr-only">Student details</Dialog.Title>
          <div className="overlay">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
