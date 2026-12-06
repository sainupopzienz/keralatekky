import {
  Server, Activity, BadgeCheck, ClipboardList, Megaphone, Database, BrainCircuit, Shield,
  Code, Layers, PenTool, Headphones, Briefcase, Users, type LucideIcon,
} from 'lucide-react';

export interface Category {
  id: string; // must match backend/categories.py
  label: string;
  icon: LucideIcon;
  /** default search phrase when a company's careers site is searched for this role */
  query: string;
}

export const CATEGORIES: Category[] = [
  { id: 'devops', label: 'DevOps', icon: Server, query: 'devops' },
  { id: 'sre', label: 'SRE', icon: Activity, query: 'sre' },
  { id: 'fullstack', label: 'Full stack', icon: Layers, query: 'full stack developer' },
  { id: 'qa', label: 'QA', icon: BadgeCheck, query: 'qa engineer' },
  { id: 'ba', label: 'Business analyst', icon: ClipboardList, query: 'business analyst' },
  { id: 'marketing', label: 'Digital marketing', icon: Megaphone, query: 'digital marketing' },
  { id: 'data', label: 'Data', icon: Database, query: 'data engineer' },
  { id: 'aiml', label: 'AI / ML', icon: BrainCircuit, query: 'machine learning' },
  { id: 'security', label: 'Security', icon: Shield, query: 'security analyst' },
  { id: 'engineering', label: 'Engineering', icon: Code, query: 'software engineer' },
  { id: 'product', label: 'Product', icon: PenTool, query: 'product manager' },
  { id: 'support', label: 'Support', icon: Headphones, query: 'technical support' },
  { id: 'management', label: 'Management', icon: Briefcase, query: 'project manager' },
  { id: 'finance-hr', label: 'Finance / HR', icon: Users, query: 'human resources' },
];

export const CATEGORY_BY_ID: Record<string, Category> = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));
