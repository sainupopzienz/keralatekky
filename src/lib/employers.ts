export interface Employer {
  id: string;
  name: string;
  kind: 'MNC' | 'Product';
  places: string;
  blurb: string;
  careers: string;
  /** careers-site search URL with {q}; null = the site has no URL-based search, so we link the careers home */
  search: string | null;
  /** role categories this employer's careers site is known to hire for (chips on the card) */
  roles: string[];
  /** name used in the synced job feed; those employers also show their roles inside this app */
  synced?: string;
}

export const EMPLOYERS: Employer[] = [
  { id: 'ey', name: 'EY', kind: 'MNC', places: 'Kochi · Trivandrum · Chennai',
    blurb: 'Global professional services network with large technology and GDS teams.',
    careers: 'https://careers.ey.com/ey/search/', search: 'https://careers.ey.com/ey/search/?q={q}',
    roles: ['devops', 'data', 'security', 'ba'] },
  { id: 'rakuten', name: 'Rakuten', kind: 'MNC', places: 'Global · India', synced: 'Rakuten',
    blurb: 'Japanese product group behind Rakuten Ichiba, Viber and Rakuten Mobile.',
    careers: 'https://rakuten.wd1.myworkdayjobs.com/en-US/RakutenInc', search: null, roles: [] },
  { id: 'ust', name: 'UST', kind: 'MNC', places: 'Trivandrum · Kochi',
    blurb: 'Digital transformation company with a large Technopark delivery centre.',
    careers: 'https://www.ust.com/en/careers', search: 'https://www.ust.com/en/jobsearch?keywords={q}',
    roles: ['devops', 'qa', 'data', 'engineering'] },
  { id: 'infosys', name: 'Infosys', kind: 'MNC', places: 'Trivandrum · Bangalore',
    blurb: 'Global IT services and consulting, with a campus in Technopark.',
    careers: 'https://career.infosys.com/joblist', search: 'https://career.infosys.com/joblist?q={q}',
    roles: ['devops', 'engineering', 'qa', 'ba'] },
  { id: 'tcs', name: 'TCS', kind: 'MNC', places: 'Kochi · Trivandrum',
    blurb: "Tata Consultancy Services, India's largest IT services employer.",
    careers: 'https://www.tcs.com/careers', search: null, roles: [] },
  { id: 'wipro', name: 'Wipro', kind: 'MNC', places: 'Kochi · Bangalore',
    blurb: 'Technology services and consulting across cloud, engineering and operations.',
    careers: 'https://careers.wipro.com/', search: 'https://careers.wipro.com/search-jobs?q={q}',
    roles: ['devops', 'engineering', 'support', 'data'] },
  { id: 'cognizant', name: 'Cognizant', kind: 'MNC', places: 'Kochi · Chennai',
    blurb: 'Engineering and technology consulting with a large Kochi campus.',
    careers: 'https://careers.cognizant.com/global/en',
    search: 'https://careers.cognizant.com/global/en/search-results?keywords={q}',
    roles: ['devops', 'qa', 'data', 'support'] },
  { id: 'accenture', name: 'Accenture', kind: 'MNC', places: 'Kochi · Trivandrum',
    blurb: 'Consulting and technology delivery across cloud, data and operations.',
    careers: 'https://www.accenture.com/in-en/careers',
    search: 'https://www.accenture.com/in-en/careers/jobsearch?jk={q}',
    roles: ['devops', 'ba', 'data', 'management'] },
  { id: 'deloitte', name: 'Deloitte', kind: 'MNC', places: 'Kochi · Hyderabad',
    blurb: 'Audit, consulting and technology services with a growing Kochi presence.',
    careers: 'https://jobsindia.deloitte.com/', search: 'https://jobsindia.deloitte.com/search/?q={q}',
    roles: ['devops', 'security', 'ba', 'data'] },
  { id: 'hcltech', name: 'HCLTech', kind: 'MNC', places: 'Chennai · Kochi',
    blurb: 'Engineering and IT services group with cloud and infrastructure practices.',
    careers: 'https://www.hcltech.com/careers', search: null, roles: [] },
  { id: 'techm', name: 'Tech Mahindra', kind: 'MNC', places: 'Kochi · Pune',
    blurb: 'Digital transformation, networks and engineering services.',
    careers: 'https://careers.techmahindra.com/', search: null, roles: [] },
  { id: 'ibm', name: 'IBM', kind: 'MNC', places: 'Kochi · Bangalore',
    blurb: 'Hybrid cloud, AI and consulting, with a long-standing Kochi centre.',
    careers: 'https://www.ibm.com/careers', search: 'https://www.ibm.com/careers/search?q={q}',
    roles: ['devops', 'aiml', 'data', 'security'] },
  { id: 'oracle', name: 'Oracle', kind: 'Product', places: 'Kochi · Bangalore',
    blurb: 'Database, cloud infrastructure and enterprise applications.',
    careers: 'https://careers.oracle.com/',
    search: 'https://careers.oracle.com/jobs/#en/sites/jobsearch/requisitions?keyword={q}',
    roles: ['devops', 'data', 'engineering', 'product'] },
  { id: 'amazon', name: 'Amazon', kind: 'Product', places: 'Kochi · Bangalore · Hyderabad',
    blurb: 'AWS, retail and operations roles across India.',
    careers: 'https://www.amazon.jobs/en', search: 'https://www.amazon.jobs/en/search?base_query={q}',
    roles: ['devops', 'sre', 'data', 'management'] },
  { id: 'adobe', name: 'Adobe', kind: 'Product', places: 'Bangalore · Noida',
    blurb: 'Creative, document and experience cloud products.',
    careers: 'https://careers.adobe.com/',
    search: 'https://careers.adobe.com/us/en/search-results?keywords={q}',
    roles: ['engineering', 'product', 'data', 'aiml'] },
  { id: 'zoho', name: 'Zoho', kind: 'Product', places: 'Chennai · Tenkasi',
    blurb: 'Bootstrapped SaaS suite built entirely in India.',
    careers: 'https://careers.zohocorp.com/jobs', search: null, roles: [] },
  { id: 'freshworks', name: 'Freshworks', kind: 'Product', places: 'Chennai · Bangalore',
    blurb: "Customer engagement software company, India's first SaaS IPO.",
    careers: 'https://www.freshworks.com/company/careers/', search: null, roles: [] },
];

export function searchUrl(e: Employer, query: string): string {
  return e.search ? e.search.replace('{q}', encodeURIComponent(query)) : e.careers;
}
