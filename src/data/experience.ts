export interface ExperienceEntry {
  role: string;
  org: string;
  period: string;
  bullets: string[];
}

export const experience: ExperienceEntry[] = [
  {
    role: 'Web Development Lead',
    org: 'STAIJA',
    period: 'Mar 2025 — Aug 2025',
    bullets: [
      'Led the build of the STAIJA website',
      'Started an onboarding program and pair programming so new interns got up to speed in half the time',
    ],
  },
  {
    role: 'Research Assistant',
    org: "Wesleyan College of Letters / Traveler's Lab",
    period: 'Feb 2024 — May 2024',
    bullets: [
      'Co-developed Constantinopolitana: Database of East Rome (CDER), a spatial encyclopedia focused on the Carolingian Empire',
      'Analyzed three Carolingian chronicles using nodegoat and QGIS for visualization and mapping',
    ],
  },
  {
    role: 'Project Manager Coordinator',
    org: 'Wesleyan University',
    period: 'Oct 2023 — Dec 2023',
    bullets: [
      'Planned, tracked and reported on about 100 university projects in Adobe Workfront',
      'Audited past projects and cleaned up the database so it loaded faster',
    ],
  },
  {
    role: 'HNG 9.0 Intern',
    org: 'HNG Internship',
    period: 'Oct 2022 — Nov 2022',
    bullets: [
      "Reviewed other interns' code every week",
      'Built and tested React web apps with other intern teams',
    ],
  },
];
