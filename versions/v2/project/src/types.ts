export interface Job {
  id: string;
  title: string;
  company: string;
  source: string;
  location: string;
  posted_iso: string;
  closes_iso: string;
  exp: string;
  emails: string[];
  phones: string[];
  url: string;
  cats: string[];
}

export interface SourceMeta {
  count: number;
  ok: boolean;
  error: string;
  at: string;
  seconds?: number;
}

export interface Payload {
  generated: string;
  count: number;
  sources: Record<string, SourceMeta>;
  jobs: Job[];
}

export interface HrCompany {
  name: string;
  emails: string[];
  jobs: number;
}
