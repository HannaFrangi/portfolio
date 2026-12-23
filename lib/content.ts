export const person = {
  email: "hannafrangi.hf@gmail.com",
  cv: "/HannaAlFrangi-CV.pdf",
  name: "Hanna Al Frangi",
  /** The shorter form used on GitHub, so AI engines treat both as one person. */
  altName: "Hanna Frangi",
  first: "Hanna",
  role: "React & React Native Developer",
  location: "Lebanon",
  github: "https://github.com/hannafrangi",
  linkedin: "https://www.linkedin.com/in/hannafrangi",
};

export type Device = "tablet" | "phones" | "laptop";

export type Project = {
  id: string;
  name: string;
  kind: string;
  summary: string;
  points: string[];
  /** What Hanna owned. The résumé lists these client projects as solo builds. */
  role: string;
  stack: string[];
  href?: string;
  hrefLabel?: string;
  device: Device;
  /** Screen image under /public/textures, or "reevu" for the drawn dashboard. */
  screen: string;
  /** For the phone + tablet pair: the desktop capture shown on the tablet behind. */
  backScreen?: string;
  /** A short "this is in production" line shown under the name, e.g. for store apps. */
  live?: string;
  /** Extra links shown after the main one, e.g. app store listings. */
  links?: { label: string; href: string }[];
};

export const featured: Project = {
  id: "robostars",
  name: "RoboStars",
  kind: "Landing page & admin dashboard",
  summary:
    "The public site for a robotics, coding and AI academy, and the tool that runs the business behind it.",
  points: [
    "Custom Next.js landing page built for clean UX, SEO and every screen size.",
    "Admin dashboard managing sessions, tutors, marketing and the gallery.",
    "Role-based access control with granular permissions across every user type.",
  ],
  stack: ["Next.js", "React", "RBAC", "SEO"],
  role: "Solo project: site and admin dashboard",
  href: "https://robostarslb.com/",
  hrefLabel: "robostarslb.com",
  device: "tablet",
  screen: "/textures/robostars-site.webp",
};

export const works: Project[] = [
  {
    id: "thebooker",
    name: "TheBooker",
    kind: "Beauty and wellness booking platform",
    summary:
      "A full booking solution for spas, barbers, hair stylists and massage therapists: customers find a service, see live availability, book and get reminded, and businesses run it all from their dashboard.",
    points: [
      "Web: built the landing page, the admin dashboard and the business dashboard.",
      "Mobile: maintain and improve the live React Native app, fixing production bugs and shipping enhancements.",
    ],
    role: "Team project: built the web side, maintain the app",
    live: "Live on the App Store and Google Play",
    stack: ["React Native", "React", "Dashboards"],
    href: "https://thebooker.online",
    hrefLabel: "thebooker.online",
    links: [
      { label: "App Store", href: "https://apps.apple.com/us/app/thebooker/id6503916811" },
      { label: "Google Play", href: "https://play.google.com/store/apps/details?id=com.thebooker&hl=en" },
    ],
    device: "phones",
    screen: "/textures/thebooker-phone.webp",
    backScreen: "/textures/thebooker-site.webp",
  },
  {
    id: "sms",
    name: "SMS Cleaning",
    kind: "Service company website",
    summary: "Built for phones first: fast to load, easy to find, with clear calls to action.",
    points: [],
    role: "Solo project",
    stack: ["React", "Vite", "SEO"],
    href: "https://smscleaninglb.com/",
    hrefLabel: "smscleaninglb.com",
    device: "phones",
    screen: "/textures/sms-cleaning-phone.webp",
    backScreen: "/textures/sms-cleaning-site.webp",
  },
  {
    id: "homeroots",
    name: "HomeRoots Interior",
    kind: "Interior design landing page",
    summary: "A visual landing page, with image optimization so the portfolio loads as well as it looks.",
    points: [],
    role: "Solo project",
    stack: ["Next.js", "Image optimization"],
    href: "https://homerootsinteriors.co/",
    hrefLabel: "homerootsinteriors.co",
    device: "laptop",
    screen: "/textures/homeroots-site.webp",
  },
  {
    id: "reevu",
    name: "Reevu",
    kind: "Restaurant review SaaS",
    summary:
      "Two fully separate dashboards: review management and analytics for each restaurant, plus a super admin panel for listings and moderation.",
    points: [
      "Business panel: review management, customer insights and performance analytics for each restaurant.",
      "Super admin panel: platform-wide oversight, restaurant listings and content moderation.",
    ],
    role: "Solo project: both dashboards",
    stack: ["React", "Analytics", "Multi-role"],
    device: "tablet",
    screen: "reevu",
  },
];

/** Employer and clients: labelled on the page as "Clients and teams", since TheBooker is an employer. */
export const clients = ["TheBooker", "RoboStars", "SMS Cleaning", "HomeRoots Interior", "Reevu"];

export const process = [
  {
    step: "01",
    title: "Discover",
    body: "Sit with the client or the team, pin down the requirements, the roles and what the product has to do.",
  },
  {
    step: "02",
    title: "Build",
    body: "React and React Native interfaces, admin panels and role-based UI, built for scale, performance and security.",
  },
  {
    step: "03",
    title: "Ship",
    body: "Production builds, SEO and Lighthouse passes, then maintenance and updates once it is live.",
  },
];

export const experience = [
  { role: "Junior Software Developer", place: "TheBooker", period: "2024 to now" },
  { role: "Freelance React Developer", place: "Self-employed", period: "2024 to now" },
  { role: "Robotics Instructor", place: "RoboStars", period: "2023 to now" },
];

export const education = [
  { title: "MSc Computer Science", place: "Lebanese International University", period: "2025 to now" },
  { title: "BSc Computer Science", place: "Lebanese International University", period: "2021 to 2025" },
];

/** What's on the go right now. Small and personal on purpose: update a line whenever it changes. */
export const currently = [
  { label: "Building", value: "The RoboStars React Native app and its dashboard, front and back end" },
  { label: "Learning", value: "Working toward a Claude certification" },
];

/** Teaching credential, alongside the Cisco networking certificates below. */
export const steam = "STEAM certified";

export const certificates = ["CCNA: Introduction to Networks", "CCNA: Routing and Switching", "IT Essentials", "Network Security"];

/** Each group names where it was actually used, from the résumé. */
export const toolkit = [
  { group: "Frontend", items: ["React.js", "Next.js", "Vite", "JavaScript (ES6+)", "HTML5", "CSS3"], usedIn: "RoboStars, HomeRoots, SMS Cleaning, Reevu" },
  { group: "Mobile", items: ["React Native"], usedIn: "TheBooker" },
  { group: "Product", items: ["Admin dashboards", "CRUD interfaces", "Role-based UI", "Responsive design"], usedIn: "RoboStars admin, Reevu, TheBooker" },
  { group: "Quality", items: ["On-page SEO", "Lighthouse", "Performance", "Cross-browser"], usedIn: "SMS Cleaning, HomeRoots, RoboStars" },
  { group: "Shipping", items: ["Git", "GitHub", "Production builds"], usedIn: "every project" },
];
