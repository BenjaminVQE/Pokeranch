import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from '../../api/client';
import { useMe } from '../../api/hooks';
import type { Profile } from '../../api/types';
import { useUi } from '../../stores/ui';
import { Modal } from './common';
import { ProfileView } from './ProfileView';

/** Another trainer's profile (read-only). Your own profile opens the editable page instead. */
export function ProfileModal() {
  const { profile, setProfile, setTab } = useUi();
  const { data: me } = useMe();
  const isMe = !!profile && profile === me?.user?.id;
  useEffect(() => {
    if (isMe) {
      setProfile(null);
      setTab('profile');
    }
  }, [isMe, setProfile, setTab]);
  const { data } = useQuery({
    queryKey: ['profile', profile],
    queryFn: () => api.get<Profile>(`/api/profile/${profile}`),
    enabled: !!profile && !isMe,
  });
  if (!profile || isMe) return null;
  return (
    <Modal onClose={() => setProfile(null)} className="profile-modal">
      {!data ? <div className="loading">Chargement…</div> : <ProfileView data={data} editable={false} />}
    </Modal>
  );
}
