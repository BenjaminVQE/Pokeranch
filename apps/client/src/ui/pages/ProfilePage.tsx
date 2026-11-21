import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import type { Profile } from '../../api/types';
import { ProfileView } from '../components/ProfileView';

export function ProfilePage() {
  const { data } = useQuery({
    queryKey: ['profile', 'me'],
    queryFn: () => api.get<Profile>('/api/profile/me'),
    staleTime: 0,
  });
  if (!data) return <div className="loading">Chargement…</div>;
  return (
    <div className="page profile-page">
      <ProfileView data={data} editable />
    </div>
  );
}
