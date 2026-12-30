import { useAccountStore } from "../../hooks/useAccountStore";

export default function AccountButton() {
  const { available, user, setOpen } = useAccountStore();
  if (!available) return null;
  return (
    <button type="button" className="btn account-button" onClick={() => setOpen(true)}>
      {user ? user.displayName : "Sign in"}
    </button>
  );
}
