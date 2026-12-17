import type { CategorySlug } from './categories';

export type TrackStatus = 'in-progress' | 'planned' | 'complete';

export interface OutlineItem {
  title: string;
  done: boolean;
}

export interface RoadmapTrack {
  slug: string;
  title: string;
  category: CategorySlug;
  status: TrackStatus;
  summary: string;
  outline: OutlineItem[];
}

export const roadmap: RoadmapTrack[] = [
  {
    slug: 'goad-light',
    title: 'GOAD Light Walkthrough',
    category: 'active-directory',
    status: 'in-progress',
    summary:
      'A full walkthrough of the GOAD Light lab: a compact Windows enterprise with two domains, misconfigured ACLs, Kerberos weaknesses, and a clear path from a low-privileged user to domain compromise.',
    outline: [
      { title: 'Lab setup and topology', done: false },
      { title: 'Enumeration and initial access', done: false },
      { title: 'AS-REP roasting and Kerberoasting', done: false },
      { title: 'Lateral movement and MSSQL abuse', done: false },
      { title: 'ACL and GPO abuse', done: false },
      { title: 'Domain admin paths', done: false },
      { title: 'What I learned', done: false },
    ],
  },
  {
    slug: 'cloud-security',
    title: 'Cloud Security',
    category: 'cloud-security',
    status: 'in-progress',
    summary:
      'Working notes on cloud security fundamentals, identity and access management, virtual networks, data protection, and cloud security posture management.',
    outline: [
      { title: 'Cloud fundamentals and shared responsibility', done: true },
      { title: 'Cloud identity and access management', done: true },
      { title: 'Cloud virtual networks', done: false },
      { title: 'Cloud data security', done: false },
      { title: 'Cloud application services and user security', done: false },
      { title: 'Multicloud and cloud security posture management', done: false },
    ],
  },
];

export const trackBySlug = Object.fromEntries(roadmap.map((track) => [track.slug, track]));
