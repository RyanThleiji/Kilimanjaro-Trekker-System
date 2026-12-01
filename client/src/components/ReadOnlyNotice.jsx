import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

// Shown to visitors and read-only accounts, in place of the Add / Edit / Delete buttons.
export default function ReadOnlyNotice({ what }) {
  const { user, loading, canEdit } = useAuth();
  if (loading || canEdit) return null;
  return (
    <p className="read-only-notice" role="note">
      {user
        ? `You are viewing ${what} in read-only mode. Ask an administrator for a ranger, staff or guide role to make changes.`
        : <>You are viewing {what} in read-only mode. <Link to="/login">Log in</Link> with a ranger, staff or guide account to make changes.</>}
    </p>
  );
}
