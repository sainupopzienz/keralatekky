import type { Job, Payload } from '@/types';

const iso = (offsetDays: number) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const mk = (
  i: number, title: string, company: string, source: string, location: string, cats: string[],
  posted: number, closes: number | null, emails: string[] = [], exp = '',
): Job => ({
  id: `sample-${i}`, title, company, source, location, cats, exp, emails, phones: [],
  posted_iso: iso(-posted), closes_iso: closes === null ? '' : iso(closes),
  url: 'https://technopark.in/job-search',
});

/** Shown only when the API cannot be reached and nothing is cached, so the app never looks broken. */
export const SAMPLE: Payload = {
  generated: new Date().toISOString(),
  count: 10,
  sources: {},
  jobs: [
    mk(1, 'DevOps Engineer', 'Sample Labs', 'Technopark', 'Thiruvananthapuram, Kerala', ['devops'], 0, 21, ['careers@example.com'], '3-5 yrs'),
    mk(2, 'Site Reliability Engineer', 'Sample Cloud', 'Infopark', 'Kochi, Kerala', ['sre'], 1, 5, ['hr@example.com'], '4+ yrs'),
    mk(3, 'Full Stack Developer (React + Node)', 'Sample Apps', 'Technopark', 'Thiruvananthapuram, Kerala', ['engineering', 'fullstack'], 2, 30, ['jobs@example.com'], '2-4 yrs'),
    mk(4, 'QA Automation Engineer', 'Sample Systems', 'Infopark', 'Kochi, Kerala', ['qa'], 3, 14, [], '3+ yrs'),
    mk(5, 'Business Analyst', 'Sample Finance', 'Technopark', 'Thiruvananthapuram, Kerala', ['ba'], 4, 10, ['hr@example.org']),
    mk(6, 'Digital Marketing Executive', 'Sample Media', 'Infopark', 'Kochi, Kerala', ['marketing'], 5, null, ['careers@example.net'], '1-3 yrs'),
    mk(7, 'Data Engineer', 'Sample Data', 'Technopark', 'Thiruvananthapuram, Kerala', ['data'], 6, 20),
    mk(8, 'Machine Learning Engineer', 'Sample AI', 'Rakuten', 'Tokyo, Japan', ['aiml'], 7, null),
    mk(9, 'Security Analyst (SOC)', 'Sample Secure', 'Infopark', 'Kochi, Kerala', ['security'], 8, 12, ['hr@example.io']),
    mk(10, 'HR Executive', 'Sample People', 'Technopark', 'Thiruvananthapuram, Kerala', ['finance-hr'], 9, 18, ['hr@example.co']),
  ],
};
