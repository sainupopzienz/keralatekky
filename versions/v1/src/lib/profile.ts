const PROFILE_KEY = 'ktj:profile:v1';
const RESUME_KEY = 'ktj:resume:v1';
export const MAX_RESUME_BYTES = 2 * 1024 * 1024;
const ALLOWED = /\.(pdf|docx?|rtf)$/i;

export interface Profile {
  name: string;
  phone: string;
  role: string;
  note: string;
}

export interface Resume {
  name: string;
  type: string;
  size: number;
  data: string; // data: URL, kept only in this browser
}

export const EMPTY_PROFILE: Profile = { name: '', phone: '', role: '', note: '' };

export function loadProfile(): Profile {
  try {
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

export function loadResume(): Resume | null {
  try {
    const r = JSON.parse(localStorage.getItem(RESUME_KEY) || 'null') as Resume | null;
    return r && typeof r.data === 'string' && r.data.startsWith('data:') ? r : null;
  } catch {
    return null;
  }
}

export function clearResume() {
  try {
    localStorage.removeItem(RESUME_KEY);
  } catch {
    /* ignore */
  }
}

/** Validates and stores a resume. Returns an error message, or '' on success. */
export async function storeResume(file: File): Promise<{ error: string; resume: Resume | null }> {
  if (!ALLOWED.test(file.name)) return { error: 'Please choose a PDF or Word file (.pdf, .doc, .docx).', resume: null };
  if (file.size > MAX_RESUME_BYTES) return { error: 'That file is over 2 MB. Please compress it and try again.', resume: null };
  const data = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(file);
  });
  const resume: Resume = { name: file.name, type: file.type || 'application/octet-stream', size: file.size, data };
  try {
    localStorage.setItem(RESUME_KEY, JSON.stringify(resume));
  } catch {
    return { error: "Your browser has no room to remember this file, but you can still attach it by hand.", resume };
  }
  return { error: '', resume };
}

export function resumeToFile(r: Resume): File {
  const [head, b64] = r.data.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] || r.type;
  const bin = atob(b64 || '');
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], r.name, { type: mime });
}

export function downloadResume(r: Resume) {
  const url = URL.createObjectURL(resumeToFile(r));
  const a = document.createElement('a');
  a.href = url;
  a.download = r.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const prettySize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
