import { useState } from "react";
import { useAccountStore } from "../../hooks/useAccountStore";
import Dialog from "../layout/Dialog";
import Profile from "./Profile";
import SignIn, { TITLES, type Page } from "./SignIn";

export default function AccountDialog({ onClose }: { onClose: () => void }) {
  const { user, resetToken } = useAccountStore();
  const [page, setPage] = useState<Page>(resetToken ? "reset" : "sign-in");

  if (user && page !== "reset") {
    return (
      <Dialog title="Your profile" onClose={onClose}>
        <Profile user={user} onClose={onClose} />
      </Dialog>
    );
  }
  return (
    <Dialog title={TITLES[page]} onClose={onClose}>
      <SignIn page={page} setPage={setPage} onDone={onClose} />
    </Dialog>
  );
}
