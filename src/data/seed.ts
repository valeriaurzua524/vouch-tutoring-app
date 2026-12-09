// Constants the UI needs before (or without) talking to the API.
// The mock users, bookings and ledger that used to live here were replaced by
// the backend in server/. The course catalog now comes from GET /api/courses.
import type { Course, Day, Role } from '../types';

export const DAYS: Day[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DAY_NAMES: Record<Day, string> = {
  Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday', Sun: 'Sunday',
};
/** Hours shown in availability grids (8 AM – 9 PM, campus time). */
export const HOURS = Array.from({ length: 14 }, (_, i) => i + 8);

/**
 * The ten-course catalog. Filled once at startup from GET /api/courses
 * (see StoreProvider), so it is empty only while the app is booting.
 * Topics are the server's tag ids, e.g. "dynamic-programming".
 */
export const COURSES: Course[] = [];

export function setCourses(list: Course[]) {
  COURSES.splice(0, COURSES.length, ...list);
}

export const courseByCode = (code: string) => COURSES.find(c => c.code === code);

/**
 * Demo accounts created by the backend when SEED_DEMO=true (server/src/db/seed.ts).
 * All fictional. They share one password, so the sign-in page and the role
 * switcher can log straight in.
 */
export const DEMO_PASSWORD = 'vouch-demo-1';

export interface DemoAccount {
  role: Role;
  name: string;
  email: string;
  blurb: string;
}

export const DEMO_ACCOUNTS: DemoAccount[] = [
  { role: 'student', name: 'Alex Kim', email: 'alex.kim@cpp.edu', blurb: 'Computer Science student, enrolled in CS 3310.' },
  { role: 'student', name: 'Jordan Lee', email: 'jordan.lee@cpp.edu', blurb: 'Civil Engineering student, enrolled in MAT 1150 and PHY 1510.' },
  { role: 'tutor', name: 'Maya Chen', email: 'maya.chen@cpp.edu', blurb: 'Tutors CS 3310, CS 2400 and CS 1400.' },
  { role: 'tutor', name: 'Diego Ramirez', email: 'diego.ramirez@cpp.edu', blurb: 'Tutors CS 3310, CS 2400 and CS 1300, in person only.' },
  { role: 'tutor', name: 'Priya Nair', email: 'priya.nair@cpp.edu', blurb: 'Tutors the calculus sequence and STA 2260, online only.' },
  { role: 'tutor', name: 'Sam Okafor', email: 'sam.okafor@cpp.edu', blurb: 'Tutors PHY 1510, CHM 1210 and MAT 1140.' },
  { role: 'admin', name: 'Vouch Admin', email: 'admin@cpp.edu', blurb: 'Learning Center staff: match requests, resolve disputes, audit.' },
];

/** The account each role switches to in the demo menu. */
export const DEFAULT_DEMO: Record<Role, DemoAccount> = {
  student: DEMO_ACCOUNTS[0],
  tutor: DEMO_ACCOUNTS[2],
  admin: DEMO_ACCOUNTS[6],
};
