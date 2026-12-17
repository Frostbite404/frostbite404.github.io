export type CategorySlug = 'web-application' | 'active-directory' | 'cloud-security' | 'tryhackme' | 'ctf' | 'car-hacking';

export interface Category {
  slug: CategorySlug;
  name: string;
  shortName: string;
  description: string;
}

export const categories: Category[] = [
  {
    slug: 'web-application',
    name: 'Web Application Security',
    shortName: 'Web Application',
    description:
      'PortSwigger lab notes on injection, SSRF, authentication flaws, request smuggling, cache poisoning, and other web vulnerability classes.',
  },
  {
    slug: 'active-directory',
    name: 'Active Directory',
    shortName: 'Active Directory',
    description:
      'Enumeration, Kerberos abuse, credential attacks, and lateral movement across Windows domains from the GOAD-Mini lab and the GOAD Light walkthrough.',
  },
  {
    slug: 'cloud-security',
    name: 'Cloud Security',
    shortName: 'Cloud',
    description:
      'Cloud fundamentals, identity and access management, network and data protection, and cloud security posture - notes from SEC510 and hands-on labs.',
  },
  {
    slug: 'tryhackme',
    name: 'TryHackMe Notes',
    shortName: 'TryHackMe',
    description:
      'Room notes and takeaways from TryHackMe paths - Active Directory, Windows internals, C2, privilege escalation, and blue-team fundamentals.',
  },
  {
    slug: 'ctf',
    name: 'CTF Notes',
    shortName: 'CTF',
    description:
      'Challenge notes and lessons learned from CTF competitions - web exploitation, forensics, crypto, and race-condition style bugs.',
  },
  {
    slug: 'car-hacking',
    name: 'Car Hacking',
    shortName: 'Car Hacking',
    description:
      'CAN bus fundamentals, frame analysis, and replay/injection techniques on an instrumented vehicle bench setup.',
  },
];

export const categoryBySlug = Object.fromEntries(
  categories.map((category) => [category.slug, category])
) as Record<CategorySlug, Category>;
