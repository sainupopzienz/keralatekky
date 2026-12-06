const PROFILE_KEY = 'ktj:profile:v1';

export interface Profile {
  name: string;
  phone: string;
  role: string;
  note: string;
}

export const EMPTY_PROFILE: Profile = { name: '', phone: '', role: '', note: '' };

export function loadProfile(): Profile {
  try {
    localStorage.removeItem('ktj:resume:v1'); // resumes are no longer stored: remove one saved by an earlier version
    return { ...EMPTY_PROFILE, ...(JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}') as Partial<Profile>) };
  } catch {
    return EMPTY_PROFILE;
  }
}

export function saveProfile(p: Profile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}
