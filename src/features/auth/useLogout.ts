import { useNavigate } from 'react-router-dom';
import { signOut } from './auth.service';

export function useLogout() {
  const navigate = useNavigate();

  return async function logout() {
    await signOut();
    navigate('/login', { replace: true });
  };
}
